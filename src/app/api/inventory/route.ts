import { route } from '@/lib/api';
import { db } from '@/lib/db';
/** Stock levels for the working branch, or all branches with ?all=1 (owner: centralized visibility). Includes valuation and low-stock flags. */
export const GET = route({ perm: 'inventory.read' }, async (c) => {
  const all = new URL(c.req.url).searchParams.get('all') === '1' && c.can('report.all');
  const ings = await db.ingredient.findMany({ where: { businessId: c.businessId, active: true }, orderBy: { name: 'asc' }, include: { inventory: { where: all ? { branch: { businessId: c.businessId } } : { branchId: c.branchId }, include: { branch: { select: { id: true, name: true } }, batches: { where: { quantity: { gt: 0 } }, orderBy: { expiresAt: 'asc' }, take: 5 } } } } });
  const rows = ings.map((i) => {
    const qty = i.inventory.reduce((s, x) => s + Number(x.quantity), 0);
    return { id: i.id, name: i.name, unit: i.unit, kind: i.kind, unitCost: Number(i.unitCost), reorderLevel: Number(i.reorderLevel), quantity: Math.round(qty * 1000) / 1000, value: Math.round(qty * Number(i.unitCost) * 100) / 100, low: qty <= Number(i.reorderLevel),
      branches: i.inventory.map((x) => ({ branchId: x.branchId, branch: x.branch.name, quantity: Number(x.quantity) })), nextExpiry: i.inventory.flatMap((x) => x.batches).map((b) => b.expiresAt).filter(Boolean).sort()[0] ?? null };
  });
  return { rows, totalValue: Math.round(rows.reduce((s, r) => s + Math.max(0, r.value), 0) * 100) / 100, lowCount: rows.filter((r) => r.low).length };
});
