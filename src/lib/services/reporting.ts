import { db } from '../db';
import { buildReport } from '../domain/reports';
import type { Ctx } from '../api';

export async function loadReport(c: Ctx, from: Date, to: Date, allBranches: boolean) {
  const branchWhere = allBranches && c.can('report.all') ? {} : { branchId: c.branchId };
  const range = { gte: from, lt: to };
  const [sales, refunds, payments, expenses, waste, batches, cats, products, branches, users] = await Promise.all([
    db.sale.findMany({ where: { businessId: c.businessId, ...branchWhere, createdAt: range }, include: { items: true } }),
    db.refund.findMany({ where: { order: { businessId: c.businessId, ...branchWhere }, createdAt: range } }),
    db.payment.findMany({ where: { status: 'VERIFIED', order: { businessId: c.businessId, ...branchWhere }, createdAt: range } }),
    db.expense.findMany({ where: { businessId: c.businessId, ...branchWhere, spentAt: range } }),
    db.inventoryMovement.findMany({ where: { type: 'WASTE', ...branchWhere, createdAt: range, ingredientId: { in: (await db.ingredient.findMany({ where: { businessId: c.businessId }, select: { id: true } })).map((i) => i.id) } } }),
    db.inventoryBatch.findMany({ where: { receivedAt: range, inventory: { ...branchWhere, ingredient: { businessId: c.businessId } } } }),
    db.category.findMany({ where: { businessId: c.businessId } }), db.product.findMany({ where: { businessId: c.businessId }, select: { id: true, station: true } }),
    db.branch.findMany({ where: { businessId: c.businessId } }), db.user.findMany({ where: { businessId: c.businessId }, select: { id: true, name: true } }),
  ]);
  const ing = new Map((await db.ingredient.findMany({ where: { businessId: c.businessId }, select: { id: true, unitCost: true } })).map((i) => [i.id, Number(i.unitCost)]));
  const bn = new Map(branches.map((b) => [b.id, b.name])); const un = new Map(users.map((u) => [u.id, u.name]));
  return buildReport({
    sales: sales.map((s) => ({ id: s.id, branchId: s.branchId, branchName: bn.get(s.branchId) ?? '?', userId: s.userId, userName: un.get(s.userId ?? '') ?? 'Self-order (QR)', createdAt: s.createdAt, subtotal: Number(s.subtotal), discountTotal: Number(s.discountTotal), taxTotal: Number(s.taxTotal), total: Number(s.total), costTotal: Number(s.costTotal),
      items: s.items.map((i) => ({ productId: i.productId, categoryId: i.categoryId, name: i.name, quantity: i.quantity, lineTotal: Number(i.lineTotal), lineCost: Number(i.lineCost) })) })),
    refunds: refunds.map((r) => ({ amount: Number(r.amount), createdAt: r.createdAt })), payments: payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
    expenses: expenses.map((e) => ({ amount: Number(e.amount) })), wasteCost: waste.reduce((s, m) => s + Math.abs(Number(m.quantity)) * (ing.get(m.ingredientId) ?? 0), 0),
    purchaseCost: batches.reduce((s, b) => s + Number(b.quantity) * Number(b.unitCost), 0),
    categories: new Map(cats.map((x) => [x.id, x.name])), kind: new Map(products.map((p) => [p.id, p.station === 'BARISTA' ? 'drink' : p.station === 'KITCHEN' ? 'food' : 'other'])),
  });
}
export function rangeFromQuery(sp: URLSearchParams) {
  const tz = 7 * 3600_000; // Cambodia day boundaries
  const day = (s: string | null, def: number) => { const d = s ? new Date(s + 'T00:00:00Z') : new Date(Math.floor((Date.now() + tz) / 86400000) * 86400000 + def * 86400000); return new Date(d.getTime() - tz); };
  return { from: day(sp.get('from'), 0), to: day(sp.get('to') ? new Date(new Date(sp.get('to') + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10) : null, 1) };
}
