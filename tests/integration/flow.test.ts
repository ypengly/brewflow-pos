/**
 * End-to-end business-flow test against a REAL PostgreSQL database.
 * Run with: TEST_DATABASE_URL=postgresql://... npm test   (skipped automatically when not set)
 * WARNING: the target database's public schema is wiped and recreated.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';

const URL = process.env.TEST_DATABASE_URL;
const d = describe.skipIf(!URL);
process.env.DATABASE_URL = URL ?? '';

d('café flow on PostgreSQL', () => {
  let db: typeof import('@/lib/db').db; let S: Awaited<ReturnType<typeof import('../../prisma/seed').seed>>;
  let orders: typeof import('@/lib/services/orders'); let svc: { tables: typeof import('@/lib/services/tables'); inv: typeof import('@/lib/services/inventory'); rep: typeof import('@/lib/services/reporting') };
  let latteId: string; let large: string; let groups: Record<string, Record<string, string>>;
  const actor = () => ({ businessId: S.biz.id, branchId: S.main.id, userId: S.cashier.id });
  const qty = async (ingredientId: string, branchId = S.main.id) => Number((await db.inventory.findUniqueOrThrow({ where: { branchId_ingredientId: { branchId, ingredientId } } })).quantity);
  const latteItem = (extra: Record<string, unknown> = {}) => ({ productId: latteId, variantId: large, quantity: 2, modifierIds: [groups.Temperature.Iced, groups.Milk['Oat Milk'], groups.Espresso['Double Shot'], groups.Extras['Vanilla Syrup']], ...extra });

  beforeAll(async () => {
    const pg = (await import('pg')).default; const c = new pg.Client({ connectionString: URL }); await c.connect();
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const dir = path.join(__dirname, '../../prisma/migrations');
    for (const m of fs.readdirSync(dir).filter((x) => !x.endsWith('.toml')).sort()) await c.query(fs.readFileSync(path.join(dir, m, 'migration.sql'), 'utf8'));
    await c.end();
    db = (await import('@/lib/db')).db; orders = await import('@/lib/services/orders');
    svc = { tables: await import('@/lib/services/tables'), inv: await import('@/lib/services/inventory'), rep: await import('@/lib/services/reporting') };
    S = await (await import('../../prisma/seed')).seed(db);
    await db.product.update({ where: { id: S.latte.id }, data: { happyHourPrice: null } }); // keep prices deterministic
    latteId = S.latte.id; large = (await db.productVariant.findFirstOrThrow({ where: { productId: latteId, name: 'Large' } })).id;
    const gs = await db.modifierGroup.findMany({ where: { businessId: S.biz.id }, include: { modifiers: true } });
    groups = Object.fromEntries(gs.map((g) => [g.name, Object.fromEntries(g.modifiers.map((m) => [m.name, m.id]))]));
    await db.cashSession.create({ data: { registerId: (await db.cashRegister.findFirstOrThrow({ where: { branchId: S.main.id } })).id, userId: S.cashier.id, openingBalance: 100 } });
  }, 60_000);
  afterAll(async () => { await db?.$disconnect(); });

  it('prices customised drinks on the server (size + modifiers + tax)', async () => {
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', items: [latteItem()] });
    expect(Number(r.order.subtotal)).toBe(11.6); expect(Number(r.order.taxTotal)).toBe(1.16); expect(Number(r.order.total)).toBe(12.76);
    const it = r.order.items[0]; expect(it.modifiers.map((m) => m.name).sort()).toEqual(['Double Shot', 'Iced', 'Oat Milk', 'Vanilla Syrup']);
    expect(Number((await db.product.findUniqueOrThrow({ where: { id: latteId } })).price)).toBe(3); // menu product untouched
  });

  it('rejects invalid customisation (required group missing, unknown modifier)', async () => {
    await expect(orders.createOrder(actor(), { type: 'TAKEAWAY', items: [{ productId: latteId, quantity: 1, modifierIds: [] }] })).rejects.toThrow(/Temperature/);
    await expect(orders.createOrder(actor(), { type: 'TAKEAWAY', items: [{ productId: latteId, quantity: 1, modifierIds: [groups.Temperature.Hot, crypto.randomUUID()] }] })).rejects.toThrow(/not available/);
  });

  it('is idempotent for duplicate submissions (client request id)', async () => {
    const input = { type: 'TAKEAWAY' as const, items: [latteItem({ quantity: 1 })], clientRequestId: 'dup-test-0001' };
    const [a, b] = await Promise.all([orders.createOrder(actor(), input), orders.createOrder(actor(), input)]);
    expect(a.order.id).toBe(b.order.id); expect(await db.order.count({ where: { clientRequestId: 'dup-test-0001' } })).toBe(1);
  });

  it('routes tickets by station and sends customisations to the barista', async () => {
    const croissant = await db.product.findFirstOrThrow({ where: { sku: 'BAK-001' } }); const water = await db.product.findFirstOrThrow({ where: { sku: 'SNK-001' } });
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', items: [latteItem({ quantity: 1, notes: 'extra hot cup' }), { productId: croissant.id, quantity: 1, modifierIds: [] }, { productId: water.id, quantity: 1, modifierIds: [] }] });
    const t = await db.kitchenTicket.findMany({ where: { orderId: r.order.id }, include: { items: true } });
    expect(t.map((x) => x.station).sort()).toEqual(['BARISTA', 'KITCHEN']);
    const bar = t.find((x) => x.station === 'BARISTA')!; expect(bar.items[0].detail).toContain('Milk: Oat Milk'); expect(bar.items[0].notes).toBe('extra hot cup');
  });

  it('takes cash, writes an immutable sale, deducts recipe + modifier stock exactly once, awards loyalty', async () => {
    const cust = await db.customer.findFirstOrThrow({ where: { businessId: S.biz.id } });
    const beans0 = await qty(S.ids.beans), oat0 = await qty(S.ids.oat), cup0 = await qty(S.ids.cup);
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', customerId: cust.id, items: [latteItem()] });
    const p = await orders.payOrder(actor(), r.order.id, [{ method: 'CASH', amount: 12.76, tendered: 20 }]);
    expect(p).toMatchObject({ paid: true });
    const pay = await db.payment.findFirstOrThrow({ where: { orderId: r.order.id } }); expect(Number(pay.change)).toBe(7.24);
    expect(await db.sale.count({ where: { orderId: r.order.id } })).toBe(1);
    // Large recipe = 22.5 g beans x2 cups x2 (double shot) = 90 g
    expect(await qty(S.ids.beans)).toBeCloseTo(beans0 - 0.09, 3); expect(await qty(S.ids.oat)).toBeCloseTo(oat0 - 0.4, 3); expect(await qty(S.ids.cup)).toBe(cup0 - 2);
    const again = await orders.payOrder(actor(), r.order.id, [{ method: 'CASH', amount: 12.76, tendered: 20 }]);
    expect(again).toMatchObject({ alreadyPaid: true }); expect(await qty(S.ids.beans)).toBeCloseTo(beans0 - 0.09, 3);
    const c2 = await db.customer.findUniqueOrThrow({ where: { id: cust.id } }); expect(c2.points).toBe(12); expect(Number(c2.lifetimeSpend)).toBe(12.76);
    expect(await db.inventoryMovement.count({ where: { refId: r.order.id, type: 'SALE' } })).toBeGreaterThanOrEqual(4);
  });

  it('survives concurrent payment attempts on one order (single sale, single deduction)', async () => {
    const cup0 = await qty(S.ids.cup);
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', items: [latteItem({ quantity: 1 })] });
    const pay = () => orders.payOrder(actor(), r.order.id, [{ method: 'CASH', amount: 6.38, tendered: 10 }]).then((x) => x, (e) => ({ error: String(e) }));
    const res = await Promise.all([pay(), pay(), pay()]);
    expect(res.filter((x) => 'paid' in x && x.paid).length).toBe(1);
    expect(await db.sale.count({ where: { orderId: r.order.id } })).toBe(1); expect(await db.payment.count({ where: { orderId: r.order.id } })).toBe(1);
    expect(await qty(S.ids.cup)).toBe(cup0 - 1);
  });

  it('refuses cash without an open session and never auto-verifies KHQR', async () => {
    const other = { ...actor(), userId: S.manager.id };
    const r = await orders.createOrder(other, { type: 'TAKEAWAY', items: [latteItem({ quantity: 1 })] });
    await expect(orders.payOrder(other, r.order.id, [{ method: 'CASH', amount: 6.38 }])).rejects.toThrow(/cash session/i);
    await orders.payOrder(actor(), r.order.id, [{ method: 'KHQR', amount: 6.38, reference: 'KH-1' }]);
    expect((await db.order.findUniqueOrThrow({ where: { id: r.order.id } })).status).toBe('OPEN');
    const pay = await db.payment.findFirstOrThrow({ where: { orderId: r.order.id } }); expect(pay.status).toBe('PENDING');
    await orders.verifyPayment(actor(), pay.id, true);
    expect((await db.order.findUniqueOrThrow({ where: { id: r.order.id } })).status).toBe('PAID');
  });

  it('redeems loyalty points and supports store credit + split payment', async () => {
    const cust = await db.customer.findFirstOrThrow({ where: { name: 'Chenda' } });
    await db.customer.update({ where: { id: cust.id }, data: { points: 100, storeCredit: 2 } });
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', customerId: cust.id, pointsToRedeem: 100, items: [latteItem({ quantity: 1 })] }); // 100 pts = $1.00
    expect(Number(r.order.total)).toBeCloseTo(5.8 + 0.58 - 1.1, 2);
    const due = Number(r.order.total);
    await orders.payOrder(actor(), r.order.id, [{ method: 'STORE_CREDIT', amount: 2 }, { method: 'CARD', amount: Math.round((due - 2) * 100) / 100, reference: '4242' }]);
    const c = await db.customer.findUniqueOrThrow({ where: { id: cust.id } });
    expect(Number(c.storeCredit)).toBe(0); expect(c.points).toBe(Math.floor(due)); // 100 spent, new points earned
  });

  it('refunds a paid order: record, status, point reversal, restock; cannot over-refund', async () => {
    const cup0 = await qty(S.ids.cup);
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', items: [latteItem({ quantity: 1 })] });
    await orders.payOrder(actor(), r.order.id, [{ method: 'CASH', amount: 6.38, tendered: 6.38 }]);
    await expect(orders.refundOrder(actor(), r.order.id, { amount: 99, method: 'CASH', reason: 'test', approvedBy: S.manager.id })).rejects.toThrow(/exceeds/);
    await orders.refundOrder(actor(), r.order.id, { amount: 6.38, method: 'CASH', reason: 'wrong drink', approvedBy: S.manager.id, restock: true });
    expect((await db.order.findUniqueOrThrow({ where: { id: r.order.id } })).status).toBe('REFUNDED');
    expect(await qty(S.ids.cup)).toBe(cup0);
    await expect(orders.refundOrder(actor(), r.order.id, { amount: 1, method: 'CASH', reason: 'again', approvedBy: S.manager.id })).rejects.toThrow(/exceeds/);
  });

  it('manages tables: occupy, split bill, merge, and frees the table after payment', async () => {
    const t = await db.cafeTable.findFirstOrThrow({ where: { branchId: S.main.id, label: '1' } });
    const r = await orders.createOrder(actor(), { type: 'DINE_IN', tableId: t.id, items: [latteItem({ quantity: 1 }), latteItem({ quantity: 1 })] });
    expect((await db.cafeTable.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('OCCUPIED');
    const item = r.order.items[0];
    const { id: splitId } = await svc.tables.splitOrder(actor(), r.order.id, [item.id]);
    expect((await db.orderItem.count({ where: { orderId: splitId } }))).toBe(1);
    expect(Number((await db.order.findUniqueOrThrow({ where: { id: r.order.id } })).total)).toBeCloseTo(6.38, 2);
    await svc.tables.mergeOrders(actor(), r.order.id, splitId);
    expect(await db.orderItem.count({ where: { orderId: r.order.id } })).toBe(2);
    expect((await db.order.findUniqueOrThrow({ where: { id: splitId } })).status).toBe('CANCELLED');
    await orders.payOrder(actor(), r.order.id, [{ method: 'CARD', amount: 12.76, reference: 'x1' }]);
    expect((await db.cafeTable.findUniqueOrThrow({ where: { id: t.id } })).status).toBe('CLEANING');
  });

  it('handles QR self-orders needing approval, then releases to the kitchen', async () => {
    const t = await db.cafeTable.findFirstOrThrow({ where: { branchId: S.main.id, label: '2' } });
    const r = await orders.createOrder({ businessId: S.biz.id, branchId: S.main.id, userId: null }, { type: 'DINE_IN', tableId: t.id, source: 'QR', items: [latteItem({ quantity: 1 })] }, { approval: 'PENDING', releaseToKitchen: false });
    expect(await db.kitchenTicket.count({ where: { orderId: r.order.id } })).toBe(0);
    await expect(orders.payOrder(actor(), r.order.id, [{ method: 'CARD', amount: 6.38, reference: 'q' }])).rejects.toThrow(/approval/);
    await orders.approveOrder(actor(), r.order.id, true);
    expect(await db.kitchenTicket.count({ where: { orderId: r.order.id } })).toBe(1);
  });

  it('keeps tenants isolated', async () => {
    const r = await orders.createOrder(actor(), { type: 'TAKEAWAY', items: [latteItem({ quantity: 1 })] });
    const evil = { businessId: crypto.randomUUID(), branchId: S.main.id, userId: S.cashier.id };
    await expect(orders.payOrder(evil, r.order.id, [{ method: 'CARD', amount: 6.38, reference: 'z' }])).rejects.toThrow(/not found/i);
    await expect(orders.cancelOrder(evil, r.order.id, 'x')).rejects.toThrow(/not found/i);
  });

  it('inventory: every change needs a reason; waste cannot exceed stock; transfers move stock between branches', async () => {
    const ctx = { businessId: S.biz.id, userId: S.manager.id };
    await expect(db.$transaction((tx) => svc.inv.applyMovement(tx, { ...ctx, branchId: S.main.id, ingredientId: S.ids.milk, type: 'WASTE', quantity: 1, reason: '' }))).rejects.toThrow(/reason/);
    await expect(db.$transaction((tx) => svc.inv.applyMovement(tx, { ...ctx, branchId: S.main.id, ingredientId: S.ids.milk, type: 'WASTE', quantity: 9999, reason: 'spoiled' }))).rejects.toThrow(/Insufficient/);
    const a0 = await qty(S.ids.milk), b0 = await qty(S.ids.milk, S.second.id);
    await svc.inv.transferStock(ctx, { fromBranchId: S.main.id, toBranchId: S.second.id, ingredientId: S.ids.milk, quantity: 5 });
    expect(await qty(S.ids.milk)).toBe(a0 - 5); expect(await qty(S.ids.milk, S.second.id)).toBe(b0 + 5);
    await db.$transaction((tx) => svc.inv.applyMovement(tx, { ...ctx, branchId: S.main.id, ingredientId: S.ids.milk, type: 'COUNT', quantity: 50, reason: 'weekly stock count' }));
    expect(await qty(S.ids.milk)).toBe(50);
  });

  it('closes a cash register with expected cash vs counted cash', async () => {
    const { sessionTotals } = await import('@/lib/services/cash'); const { closeSession } = await import('@/lib/domain/payments');
    const s = await db.cashSession.findFirstOrThrow({ where: { userId: S.cashier.id, status: 'OPEN' } });
    const t = await sessionTotals(s.id);
    expect(t.cashIn).toBeCloseTo(12.76 + 6.38 + 6.38, 2); // three paid-in-cash orders; refund of 6.38 cash is separate
    expect(t.cashRefunds).toBe(6.38);
    expect(closeSession(100, t.cashIn, t.cashRefunds, 100 + t.cashIn - t.cashRefunds - 1).discrepancyCents).toBe(-100);
  });

  it('reports come from real sale records', async () => {
    const c = { businessId: S.biz.id, branchId: S.main.id, can: () => true } as never;
    const rep = await svc.rep.loadReport(c, new Date(Date.now() - 86400000), new Date(Date.now() + 86400000), false);
    const sales = await db.sale.findMany({ where: { businessId: S.biz.id } });
    expect(rep.totals.orders).toBe(sales.length);
    expect(rep.totals.revenue).toBeCloseTo(sales.reduce((a, s) => a + Number(s.total), 0), 2);
    expect(rep.totals.refunds).toBe(6.38); expect(rep.bestDrinks[0].name).toContain('Iced Latte'); expect(rep.totals.grossProfit).toBeGreaterThan(0);
  });
});
