import { db, Tx } from '../db';
import { Prisma } from '@prisma/client';
import { HttpError } from '../api';
import { audit } from '../audit';
import { branchChannel, publish } from '../events';
import { discountCents, DiscountType, GroupDef, isHappyHour, priceLine, priceOrder, validateSelection } from '../domain/pricing';
import { fromCents, toCents } from '../domain/money';
import { settlePayments, PaymentInput } from '../domain/payments';
import { redeemValueCents, pointsEarned, tierFor } from '../domain/loyalty';
import { consumption, ModifierUse, round3, Unit } from '../domain/stock';
import { describeModifiers, routeToStations } from '../domain/kds';

export interface Actor { businessId: string; branchId: string; userId: string | null }
export interface ItemInput { productId: string; variantId?: string | null; quantity: number; modifierIds?: string[]; notes?: string; discountType?: DiscountType | null; discountValue?: number | null }
export interface OrderInput {
  type: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'; tableId?: string | null; customerId?: string | null; notes?: string;
  items: ItemInput[]; discountType?: DiscountType | null; discountValue?: number | null; pointsToRedeem?: number;
  hold?: boolean; clientRequestId?: string; source?: 'POS' | 'QR';
}
const D = (n: number) => new Prisma.Decimal(n);
const N = (d: Prisma.Decimal | number | null | undefined) => Number(d ?? 0);

export async function getSettings(tx: Tx | typeof db, businessId: string) {
  const s = await tx.businessSetting.findUnique({ where: { businessId } });
  if (!s) throw new HttpError(500, 'Business settings missing');
  return s;
}

async function nextNumber(tx: Tx, branchId: string, prefix: string) {
  const b = await tx.branch.update({ where: { id: branchId }, data: { orderSeq: { increment: 1 } } });
  return `${prefix}-${b.id.slice(0, 4).toUpperCase()}-${String(b.orderSeq).padStart(6, '0')}`;
}


/** Variant-specific recipe if present, otherwise the product's default recipe. */
async function findRecipe(tx: Tx, productId: string, variantId: string | null) {
  const recipes = await tx.recipe.findMany({ where: { productId, OR: [{ variantId: null }, ...(variantId ? [{ variantId }] : [])] }, include: { items: { include: { ingredient: true } } } });
  return (variantId && recipes.find((x) => x.variantId === variantId)) || recipes.find((x) => x.variantId === null) || null;
}

/** Recipe + modifier ingredient cost for one unit (falls back to the product cost price when no recipe exists). */
async function unitCost(tx: Tx, productId: string, variantId: string | null, fallback: number, modifierIds: string[]) {
  const r = await findRecipe(tx, productId, variantId);
  const lineCost = (it: { quantity: Prisma.Decimal; unit: string; ingredient: { unit: string; unitCost: Prisma.Decimal } }) => N(it.quantity) * convert(it.unit as Unit, it.ingredient.unit as Unit) * N(it.ingredient.unitCost);
  let cost = r ? r.items.reduce((s, it) => s + lineCost(it), 0) : fallback;
  if (modifierIds.length) {
    const mods = await tx.modifier.findMany({ where: { id: { in: modifierIds }, ingredientId: { not: null } } });
    for (const m of mods) {
      const ing = await tx.ingredient.findUnique({ where: { id: m.ingredientId! } }); if (!ing) continue;
      if (m.ingredientQty) cost += N(m.ingredientQty) * convert((m.ingredientUnit ?? ing.unit) as Unit, ing.unit as Unit) * N(ing.unitCost);
      else if (m.ingredientMultiplier && r) { const line = r.items.find((x) => x.ingredientId === ing.id); if (line) cost += lineCost(line) * (N(m.ingredientMultiplier) - 1); }
    }
  }
  return Math.round(cost * 100) / 100;
}
const F: Record<string, [string, number]> = { G: ['m', 1], KG: ['m', 1000], ML: ['v', 1], L: ['v', 1000], PCS: ['p', 1] };
const convert = (from: Unit, to: Unit) => (F[from][0] === F[to][0] ? F[from][1] / F[to][1] : 0);

async function buildItem(tx: Tx, a: Actor, it: ItemInput, tzOffsetMin: number) {
  const p = await tx.product.findFirst({
    where: { id: it.productId, businessId: a.businessId, active: true },
    include: { variants: true, modifierGroups: { include: { group: { include: { modifiers: true } } } }, branchPrices: { where: { branchId: a.branchId } } },
  });
  if (!p) throw new HttpError(404, 'Product not found');
  const bp = p.branchPrices[0];
  if (!p.available || (bp && !bp.available)) throw new HttpError(422, `${p.name} is currently unavailable`);
  const variant = it.variantId ? p.variants.find((v) => v.id === it.variantId) : undefined;
  if (it.variantId && !variant) throw new HttpError(422, 'Invalid size/variant');
  let base = bp?.price != null ? N(bp.price) : N(p.price);
  if (p.happyHourPrice != null && isHappyHour(p.happyHourStart, p.happyHourEnd, new Date(), tzOffsetMin)) base = Math.min(base, N(p.happyHourPrice));
  const groups: GroupDef[] = p.modifierGroups.map(({ group: g }) => ({
    id: g.id, name: g.name, required: g.required, minSelect: g.minSelect, maxSelect: g.maxSelect,
    modifiers: g.modifiers.map((m) => ({ id: m.id, groupId: m.groupId, name: m.name, priceDelta: N(m.priceDelta), active: m.active })),
  }));
  const picked = validateSelection(groups, it.modifierIds ?? []);
  const priced = priceLine({ basePrice: base, variantDelta: variant ? N(variant.priceDelta) : 0, quantity: it.quantity, selected: picked, discountType: it.discountType, discountValue: it.discountValue });
  const gname = new Map(groups.map((g) => [g.id, g.name]));
  const cost = await unitCost(tx, p.id, variant?.id ?? null, N(p.costPrice), picked.map((m) => m.id));
  return { p, variant, picked, priced, gname, cost };
}

export async function recalcOrder(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  const s = await getSettings(tx, o.businessId);
  const lines = o.items.map((i) => {
    const gross = toCents(N(i.unitPrice)) * i.quantity; const disc = toCents(N(i.lineDiscount));
    return { unitCents: toCents(N(i.unitPrice)), grossCents: gross, discountCents: disc, totalCents: gross - disc };
  });
  const net = lines.reduce((x, l) => x + l.totalCents, 0);
  const pts = o.pointsRedeemed ? Math.round(o.pointsRedeemed * N(s.pointValue) * 100) : 0;
  const t = priceOrder({ lines, discountType: o.discountType, discountValue: o.discountValue == null ? null : N(o.discountValue), taxRatePercent: N(s.taxRate), taxInclusive: s.taxInclusive, pointsDiscountCents: Math.min(pts, net) });
  return tx.order.update({ where: { id: orderId }, data: { subtotal: D(fromCents(t.subtotal)), discountTotal: D(fromCents(t.discount)), taxTotal: D(fromCents(t.tax)), total: D(fromCents(t.total)) } });
}

async function insertItems(tx: Tx, a: Actor, orderId: string, items: ItemInput[], tzOffset: number) {
  for (const it of items) {
    const b = await buildItem(tx, a, it, tzOffset);
    await tx.orderItem.create({
      data: {
        orderId, productId: b.p.id, variantId: b.variant?.id ?? null,
        nameSnapshot: b.variant ? `${b.p.name} (${b.variant.name})` : b.p.name, skuSnapshot: b.p.sku, station: b.p.station,
        quantity: it.quantity, unitPrice: D(fromCents(b.priced.unitCents)), costSnapshot: D(b.cost),
        discountType: it.discountType ?? null, discountValue: it.discountValue ?? null, lineDiscount: D(fromCents(b.priced.discountCents)),
        lineTotal: D(fromCents(b.priced.totalCents)), notes: it.notes,
        modifiers: { create: b.picked.map((m) => ({ modifierId: m.id, groupName: b.gname.get(m.groupId) ?? '', name: m.name, priceDelta: D(m.priceDelta) })) },
      },
    });
  }
}

export async function createOrder(a: Actor, input: OrderInput, extra: { approval?: 'NOT_REQUIRED' | 'PENDING'; releaseToKitchen?: boolean } = {}) {
  if (input.clientRequestId) {
    const dup = await db.order.findUnique({ where: { clientRequestId: input.clientRequestId }, include: { items: { include: { modifiers: true } } } });
    if (dup) return { order: dup, duplicate: true };
  }
  try {
    const res = await db.$transaction(async (tx) => {
      const s = await getSettings(tx, a.businessId);
      const tz = 7 * 60;
      if (input.tableId) {
        const t = await tx.cafeTable.findFirst({ where: { id: input.tableId, branchId: a.branchId } });
        if (!t) throw new HttpError(404, 'Table not found');
      }
      if (input.customerId) {
        const c = await tx.customer.findFirst({ where: { id: input.customerId, businessId: a.businessId } });
        if (!c) throw new HttpError(404, 'Customer not found');
      }
      let points = 0;
      if (input.pointsToRedeem && input.customerId) {
        const c = await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } });
        points = c.points >= input.pointsToRedeem ? input.pointsToRedeem : (() => { throw new Error('Insufficient loyalty points'); })();
      }
      const number = await nextNumber(tx, a.branchId, s.invoicePrefix);
      const order = await tx.order.create({
        data: {
          businessId: a.businessId, branchId: a.branchId, tableId: input.tableId ?? null, customerId: input.customerId ?? null, userId: a.userId,
          number, type: input.type, source: input.source ?? 'POS', status: input.hold ? 'HELD' : 'OPEN', approval: extra.approval ?? 'NOT_REQUIRED',
          clientRequestId: input.clientRequestId ?? null, notes: input.notes, discountType: input.discountType ?? null,
          discountValue: input.discountValue ?? null, pointsRedeemed: points,
          accessToken: input.source === 'QR' ? crypto.randomUUID() : null,
        },
      });
      await insertItems(tx, a, order.id, input.items, tz);
      const total = await recalcOrder(tx, order.id);
      if (points) { // cap points so they never exceed the order value
        const r = redeemValueCents(points, points, { pointsPerUnit: N(s.pointsPerUnit), pointValue: N(s.pointValue) }, toCents(N(total.subtotal) - N(total.discountTotal)) + toCents(N(total.discountTotal)));
        if (r.points !== points) { await tx.order.update({ where: { id: order.id }, data: { pointsRedeemed: r.points } }); await recalcOrder(tx, order.id); }
      }
      if (input.tableId && input.type === 'DINE_IN' && !input.hold) await tx.cafeTable.update({ where: { id: input.tableId }, data: { status: 'OCCUPIED' } });
      if (!input.hold && extra.releaseToKitchen !== false) await releaseToKitchen(tx, order.id);
      await audit(a, 'order.create', 'Order', order.id, { number, source: input.source ?? 'POS' }, tx);
      return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: { include: { modifiers: true } } } });
    }, { timeout: 15000 });
    publish(branchChannel(a.branchId), 'order', { id: res.id });
    return { order: res, duplicate: false };
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002' && input.clientRequestId) { // concurrent duplicate submission
      const dup = await db.order.findUnique({ where: { clientRequestId: input.clientRequestId }, include: { items: { include: { modifiers: true } } } });
      if (dup) return { order: dup, duplicate: true };
    }
    throw e;
  }
}

export async function addItems(a: Actor, orderId: string, items: ItemInput[]) {
  const res = await db.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, businessId: a.businessId, branchId: a.branchId } });
    if (!o) throw new HttpError(404, 'Order not found');
    if (!['OPEN', 'HELD'].includes(o.status)) throw new Error('Order is closed and cannot be changed');
    await insertItems(tx, a, orderId, items, 7 * 60);
    await recalcOrder(tx, orderId);
    if (o.status === 'OPEN' && o.approval !== 'PENDING') await releaseToKitchen(tx, orderId);
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { modifiers: true } } } });
  });
  publish(branchChannel(a.branchId), 'order', { id: orderId });
  return res;
}

export async function removeItem(a: Actor, orderId: string, itemId: string) {
  await db.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, businessId: a.businessId, branchId: a.branchId } });
    if (!o || !['OPEN', 'HELD'].includes(o.status)) throw new Error('Order is closed and cannot be changed');
    const sent = await tx.kitchenTicketItem.findFirst({ where: { orderItemId: itemId } });
    if (sent) throw new Error('Item already sent to the kitchen; cancel the order or ask a manager');
    await tx.orderItem.delete({ where: { id: itemId } });
    await recalcOrder(tx, orderId);
  });
}

/** Create/extend one ticket per station for any order items not yet sent. Safe to call repeatedly. */
export async function releaseToKitchen(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { table: true, items: { include: { modifiers: true } } } });
  const sent = new Set((await tx.kitchenTicketItem.findMany({ where: { ticket: { orderId } }, select: { orderItemId: true } })).map((x) => x.orderItemId));
  const fresh = o.items.filter((i) => !sent.has(i.id));
  if (!fresh.length) return;
  const routed = routeToStations(fresh.map((i) => ({ orderItemId: i.id, name: i.nameSnapshot, quantity: i.quantity, station: i.station, detail: describeModifiers(i.modifiers), notes: i.notes ?? undefined })));
  for (const [station, its] of routed) {
    const t = await tx.kitchenTicket.upsert({
      where: { orderId_station: { orderId, station } }, create: { orderId, branchId: o.branchId, station },
      update: { status: 'NEW', readyAt: null },
    });
    await tx.kitchenTicketItem.createMany({ data: its.map((i) => ({ ticketId: t.id, orderItemId: i.orderItemId, name: i.name, quantity: i.quantity, detail: i.detail, notes: i.notes })) });
  }
  publish(branchChannel(o.branchId), 'ticket', { orderId });
}

export async function approveOrder(a: Actor, orderId: string, approve: boolean) {
  await db.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, businessId: a.businessId, branchId: a.branchId, approval: 'PENDING' } });
    if (!o) throw new HttpError(404, 'No pending order');
    if (!approve) { await tx.order.update({ where: { id: orderId }, data: { approval: 'REJECTED', status: 'CANCELLED' } }); return; }
    await tx.order.update({ where: { id: orderId }, data: { approval: 'APPROVED' } });
    const s = await getSettings(tx, a.businessId);
    if (!s.qrPayFirst) await releaseToKitchen(tx, orderId);
    if (o.tableId) await tx.cafeTable.update({ where: { id: o.tableId }, data: { status: 'OCCUPIED' } });
  });
  publish(branchChannel(a.branchId), 'order', { id: orderId });
}

export async function cancelOrder(a: Actor, orderId: string, reason: string) {
  await db.$transaction(async (tx) => {
    const o = await tx.order.findFirst({ where: { id: orderId, businessId: a.businessId, branchId: a.branchId }, include: { payments: true } });
    if (!o) throw new HttpError(404, 'Order not found');
    if (!['OPEN', 'HELD'].includes(o.status)) throw new Error('Only unpaid orders can be cancelled; use a refund for paid orders');
    if (o.payments.some((p) => p.status === 'VERIFIED')) throw new Error('Order has payments; refund instead');
    await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } });
    await tx.kitchenTicket.updateMany({ where: { orderId }, data: { status: 'CANCELLED' } });
    await freeTableIfIdle(tx, o.tableId, orderId);
    await audit(a, 'order.cancel', 'Order', orderId, { reason }, tx);
  });
  publish(branchChannel(a.branchId), 'order', { id: orderId });
}

export async function freeTableIfIdle(tx: Tx, tableId: string | null, exceptOrderId?: string) {
  if (!tableId) return;
  const open = await tx.order.count({ where: { tableId, status: { in: ['OPEN', 'HELD'] }, id: { not: exceptOrderId } } });
  if (!open) await tx.cafeTable.update({ where: { id: tableId }, data: { status: 'CLEANING' } });
}

async function lockOrder(tx: Tx, orderId: string) { await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`; }

export async function payOrder(a: Actor, orderId: string, payments: PaymentInput[], opts: { allowPartial?: boolean } = {}) {
  const res = await db.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findFirst({ where: { id: orderId, businessId: a.businessId, branchId: a.branchId }, include: { payments: true } });
    if (!o) throw new HttpError(404, 'Order not found');
    if (o.status === 'PAID') return { orderId, alreadyPaid: true };
    if (!['OPEN', 'HELD'].includes(o.status)) throw new Error('Order cannot be paid in its current state');
    if (o.approval === 'PENDING') throw new Error('Order is awaiting staff approval');
    const open = o.payments.filter((p) => p.status !== 'FAILED').reduce((s, p) => s + toCents(N(p.amount)), 0);
    const due = toCents(N(o.total)) - open;
    if (due <= 0) throw new Error('Payment already recorded for the full amount');
    const session = await tx.cashSession.findFirst({ where: { userId: a.userId ?? '', status: 'OPEN', register: { branchId: a.branchId } } });
    if (payments.some((p) => p.method === 'CASH') && !session) throw new Error('No open cash session. Open the register before accepting cash');
    const r = settlePayments(due, payments, { allowPartial: opts.allowPartial ?? false });
    for (const p of r.results) {
      if (p.method === 'STORE_CREDIT') {
        if (!o.customerId) throw new Error('Store credit needs a customer attached');
        const upd = await tx.customer.updateMany({ where: { id: o.customerId, storeCredit: { gte: D(fromCents(p.appliedCents)) } }, data: { storeCredit: { decrement: D(fromCents(p.appliedCents)) } } });
        if (!upd.count) throw new Error('Insufficient store credit');
      }
      await tx.payment.create({ data: { orderId, method: p.method, amount: D(fromCents(p.appliedCents)), tendered: p.method === 'CASH' ? D(p.tendered ?? p.amount) : null, change: p.method === 'CASH' ? D(fromCents(p.changeCents)) : null, reference: p.reference, status: p.status, sessionId: session?.id, verifiedBy: p.status === 'VERIFIED' ? a.userId : null } });
    }
    const done = await finalizeIfPaid(tx, orderId);
    await audit(a, 'payment.record', 'Order', orderId, { methods: payments.map((p) => p.method), done }, tx);
    return { orderId, alreadyPaid: false, paid: done };
  }, { timeout: 20000 });
  publish(branchChannel(a.branchId), 'order', { id: orderId });
  return res;
}

export async function verifyPayment(a: Actor, paymentId: string, ok: boolean) {
  const res = await db.$transaction(async (tx) => {
    const p = await tx.payment.findFirst({ where: { id: paymentId, order: { businessId: a.businessId, branchId: a.branchId } } });
    if (!p) throw new HttpError(404, 'Payment not found');
    await lockOrder(tx, p.orderId);
    if (p.status !== 'PENDING') throw new Error('Payment is not pending verification');
    await tx.payment.update({ where: { id: p.id }, data: { status: ok ? 'VERIFIED' : 'FAILED', verifiedBy: a.userId } });
    const paid = ok ? await finalizeIfPaid(tx, p.orderId) : false;
    await audit(a, ok ? 'payment.verify' : 'payment.reject', 'Payment', p.id, {}, tx);
    return { orderId: p.orderId, paid };
  });
  publish(branchChannel(a.branchId), 'order', { id: res.orderId });
  return res;
}

/** Marks the order PAID exactly once, then writes the immutable sale, deducts stock, and awards loyalty. */
async function finalizeIfPaid(tx: Tx, orderId: string): Promise<boolean> {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { payments: true, items: { include: { modifiers: true } } } });
  if (o.status === 'PAID') return true;
  const verified = o.payments.filter((p) => p.status === 'VERIFIED').reduce((s, p) => s + toCents(N(p.amount)), 0);
  if (verified < toCents(N(o.total))) return false;
  await tx.order.update({ where: { id: orderId }, data: { status: 'PAID', paidAt: new Date() } });
  const prods = await tx.product.findMany({ where: { id: { in: o.items.map((i) => i.productId) } }, select: { id: true, categoryId: true } });
  const cat = new Map(prods.map((p) => [p.id, p.categoryId]));
  const costTotal = o.items.reduce((s, i) => s + N(i.costSnapshot) * i.quantity, 0);
  await tx.sale.create({
    data: {
      orderId, businessId: o.businessId, branchId: o.branchId, userId: o.userId, invoiceNo: o.number, subtotal: o.subtotal, discountTotal: o.discountTotal, taxTotal: o.taxTotal, total: o.total,
      costTotal: D(Math.round(costTotal * 100) / 100), paymentSummary: [...new Set(o.payments.filter((p) => p.status === 'VERIFIED').map((p) => p.method))].join('+'),
      items: { create: o.items.map((i) => ({ productId: i.productId, categoryId: cat.get(i.productId) ?? null, name: i.nameSnapshot, quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: i.lineTotal, lineCost: D(Math.round(N(i.costSnapshot) * i.quantity * 100) / 100) })) },
    },
  });
  await releaseToKitchen(tx, orderId); // pay-first flows (QR) release now
  await deductStock(tx, o.id);
  if (o.customerId) await awardLoyalty(tx, o.id);
  await freeTableIfIdle(tx, o.tableId, orderId);
  if (o.tableId) { const still = await tx.order.count({ where: { tableId: o.tableId, status: 'OPEN' } }); if (!still) await tx.cafeTable.update({ where: { id: o.tableId }, data: { status: 'CLEANING' } }); }
  return true;
}

export async function deductStock(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { modifiers: true } } } });
  if (o.stockDeducted) return;
  const flag = await tx.order.updateMany({ where: { id: orderId, stockDeducted: false }, data: { stockDeducted: true } });
  if (!flag.count) return; // another worker already did it
  const ings = new Map<string, { id: string; unit: Unit; reorderLevel: number; name: string }>();
  const total = new Map<string, number>();
  for (const it of o.items) {
    const r = await findRecipe(tx, it.productId, it.variantId);
    const mods = it.modifiers.length ? await tx.modifier.findMany({ where: { id: { in: it.modifiers.map((m) => m.modifierId) } } }) : [];
    const modIngs = mods.filter((m) => m.ingredientId).length ? await tx.ingredient.findMany({ where: { id: { in: mods.map((m) => m.ingredientId!).filter(Boolean) } } }) : [];
    r?.items.forEach((x) => ings.set(x.ingredientId, { id: x.ingredientId, unit: x.ingredient.unit as Unit, reorderLevel: N(x.ingredient.reorderLevel), name: x.ingredient.name }));
    modIngs.forEach((x) => ings.set(x.id, { id: x.id, unit: x.unit as Unit, reorderLevel: N(x.reorderLevel), name: x.name }));
    const uses: ModifierUse[] = mods.map((m) => ({ ingredientId: m.ingredientId, ingredientQty: m.ingredientQty ? N(m.ingredientQty) : null, multiplier: m.ingredientMultiplier ? N(m.ingredientMultiplier) : null, unit: (m.ingredientUnit ?? modIngs.find((x) => x.id === m.ingredientId)?.unit) as Unit | undefined }));
    const c = consumption((r?.items ?? []).map((x) => ({ ingredientId: x.ingredientId, quantity: N(x.quantity), unit: x.unit as Unit })), uses, it.quantity, new Map([...ings].map(([k, v]) => [k, { id: k, unit: v.unit }])));
    c.forEach((q, id) => total.set(id, (total.get(id) ?? 0) + q));
  }
  for (const [ingredientId, q0] of total) {
    const q = round3(q0); if (q <= 0) continue;
    const before = await tx.inventory.findUnique({ where: { branchId_ingredientId: { branchId: o.branchId, ingredientId } } });
    const inv = await tx.inventory.upsert({ where: { branchId_ingredientId: { branchId: o.branchId, ingredientId } }, create: { branchId: o.branchId, ingredientId, quantity: D(-q) }, update: { quantity: { decrement: D(q) } } });
    await tx.inventoryMovement.create({ data: { branchId: o.branchId, ingredientId, type: 'SALE', quantity: D(-q), balanceAfter: inv.quantity, reason: `Sale ${o.number}`, refType: 'ORDER', refId: orderId, userId: o.userId } });
    const meta = ings.get(ingredientId)!;
    if (N(inv.quantity) <= meta.reorderLevel && N(before?.quantity ?? Infinity) > meta.reorderLevel)
      await tx.notification.create({ data: { businessId: o.businessId, branchId: o.branchId, type: 'LOW_STOCK', message: `Low stock: ${meta.name} (${N(inv.quantity)} ${meta.unit.toLowerCase()} left)` } });
  }
}

async function awardLoyalty(tx: Tx, orderId: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  const s = await getSettings(tx, o.businessId);
  const c = await tx.customer.findUniqueOrThrow({ where: { id: o.customerId! } });
  const cfg = { pointsPerUnit: N(s.pointsPerUnit), pointValue: N(s.pointValue) };
  if (o.pointsRedeemed > 0) {
    const upd = await tx.customer.updateMany({ where: { id: c.id, points: { gte: o.pointsRedeemed } }, data: { points: { decrement: o.pointsRedeemed } } });
    if (!upd.count) throw new Error('Insufficient loyalty points');
    await tx.loyaltyTransaction.create({ data: { customerId: c.id, orderId, type: 'REDEEM', points: -o.pointsRedeemed, note: `Redeemed on ${o.number}` } });
  }
  const earned = pointsEarned(N(o.total), cfg, N(c.lifetimeSpend));
  const spend = N(c.lifetimeSpend) + N(o.total);
  await tx.customer.update({ where: { id: c.id }, data: { points: { increment: earned }, lifetimeSpend: D(spend), tier: tierFor(spend).name } });
  if (earned > 0) await tx.loyaltyTransaction.create({ data: { customerId: c.id, orderId, type: 'EARN', points: earned, note: `Earned on ${o.number}`, expiresAt: new Date(Date.now() + s.pointsExpiryDays * 86400000) } });
}

export async function refundOrder(a: Actor, orderId: string, p: { amount: number; method: 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'QR' | 'KHQR' | 'STORE_CREDIT'; reason: string; approvedBy: string; restock?: boolean }) {
  const res = await db.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    const o = await tx.order.findFirst({ where: { id: orderId, businessId: a.businessId, branchId: a.branchId }, include: { refunds: true } });
    if (!o) throw new HttpError(404, 'Order not found');
    if (!['PAID', 'REFUNDED'].includes(o.status)) throw new Error('Refund is only possible for paid orders');
    const refunded = o.refunds.reduce((s, r) => s + toCents(N(r.amount)), 0);
    const amt = toCents(p.amount);
    if (amt <= 0 || amt + refunded > toCents(N(o.total))) throw new Error('Refund amount exceeds what was paid');
    const session = await tx.cashSession.findFirst({ where: { userId: a.userId ?? '', status: 'OPEN', register: { branchId: a.branchId } } });
    if (p.method === 'CASH' && !session) throw new Error('No open cash session for a cash refund');
    const refund = await tx.refund.create({ data: { orderId, amount: D(p.amount), method: p.method, reason: p.reason, approvedBy: p.approvedBy, sessionId: session?.id } });
    if (p.method === 'STORE_CREDIT' && o.customerId) await tx.customer.update({ where: { id: o.customerId }, data: { storeCredit: { increment: D(p.amount) } } });
    const full = amt + refunded === toCents(N(o.total));
    if (full) {
      await tx.order.update({ where: { id: orderId }, data: { status: 'REFUNDED' } });
      if (o.customerId) { // reverse earned points once
        const earn = await tx.loyaltyTransaction.findUnique({ where: { orderId_type: { orderId, type: 'EARN' } } });
        const already = await tx.loyaltyTransaction.findUnique({ where: { orderId_type: { orderId, type: 'ADJUST' } } });
        if (earn && !already) { await tx.customer.update({ where: { id: o.customerId }, data: { points: { decrement: earn.points } } }); await tx.loyaltyTransaction.create({ data: { customerId: o.customerId, orderId, type: 'ADJUST', points: -earn.points, note: `Refund ${o.number}` } }); }
      }
    }
    if (p.restock && full) await restock(tx, orderId, a.userId);
    await audit(a, 'refund.create', 'Order', orderId, { amount: p.amount, method: p.method, approvedBy: p.approvedBy, reason: p.reason }, tx);
    return refund;
  });
  publish(branchChannel(a.branchId), 'order', { id: orderId });
  return res;
}

async function restock(tx: Tx, orderId: string, userId: string | null) {
  const sold = await tx.inventoryMovement.findMany({ where: { refType: 'ORDER', refId: orderId, type: 'SALE' } });
  for (const m of sold) {
    const inv = await tx.inventory.update({ where: { branchId_ingredientId: { branchId: m.branchId, ingredientId: m.ingredientId } }, data: { quantity: { increment: D(-N(m.quantity)) } } });
    await tx.inventoryMovement.create({ data: { branchId: m.branchId, ingredientId: m.ingredientId, type: 'RETURN', quantity: D(-N(m.quantity)), balanceAfter: inv.quantity, reason: 'Refund restock', refType: 'ORDER', refId: orderId, userId } });
  }
}

export { discountCents };
