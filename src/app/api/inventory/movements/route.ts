import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'inventory.read' }, async (c) => {
  const ing = new URL(c.req.url).searchParams.get('ingredientId') ?? undefined;
  const rows = await db.inventoryMovement.findMany({ where: { branchId: c.branchId, ingredientId: ing }, orderBy: { createdAt: 'desc' }, take: 200 });
  const names = new Map((await db.ingredient.findMany({ where: { businessId: c.businessId }, select: { id: true, name: true, unit: true } })).map((i) => [i.id, i]));
  return rows.map((r) => ({ ...r, quantity: Number(r.quantity), balanceAfter: Number(r.balanceAfter), ingredient: names.get(r.ingredientId)?.name, unit: names.get(r.ingredientId)?.unit }));
});
