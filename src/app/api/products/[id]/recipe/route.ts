import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { recipeCost, margin, Unit } from '@/lib/domain/stock';
import { audit } from '@/lib/audit';
const body = z.object({ recipes: z.array(z.object({ variantId: z.string().uuid().nullable(), items: z.array(z.object({ ingredientId: z.string().uuid(), quantity: z.coerce.number().positive(), unit: z.enum(['G', 'KG', 'ML', 'L', 'PCS']) })).max(40) })).max(20) });
async function summary(productId: string, businessId: string) {
  const p = await db.product.findFirst({ where: { id: productId, businessId }, include: { variants: true, recipes: { include: { items: { include: { ingredient: true } } } } } });
  if (!p) throw new HttpError(404, 'Product not found');
  return { productId, price: Number(p.price), recipes: p.recipes.map((r) => {
    const cost = recipeCost(r.items.map((i) => ({ quantity: Number(i.quantity), unit: i.unit as Unit, stockUnit: i.ingredient.unit as Unit, unitCost: Number(i.ingredient.unitCost) })));
    const v = p.variants.find((x) => x.id === r.variantId); const price = Number(p.price) + Number(v?.priceDelta ?? 0);
    return { id: r.id, variantId: r.variantId, variantName: v?.name ?? 'Default', cost: Math.round(cost * 100) / 100, price, grossProfit: Math.round((price - cost) * 100) / 100, marginPct: Math.round(margin(price, cost) * 10) / 10, items: r.items.map((i) => ({ ingredientId: i.ingredientId, name: i.ingredient.name, quantity: Number(i.quantity), unit: i.unit })) };
  }) };
}
export const GET = route({ perm: 'menu.read' }, (c) => summary(c.params.id, c.businessId));
export const PUT = route({ perm: 'menu.manage', body }, async (c, b) => {
  const p = await db.product.findFirst({ where: { id: c.params.id, businessId: c.businessId }, include: { variants: true } });
  if (!p) throw new HttpError(404, 'Product not found');
  const ids = b.recipes.flatMap((r) => r.items.map((i) => i.ingredientId));
  const found = await db.ingredient.findMany({ where: { id: { in: ids }, businessId: c.businessId } });
  if (new Set(ids).size !== found.length) throw new HttpError(422, 'Unknown ingredient in recipe');
  const { convertUnit } = await import('@/lib/domain/stock');
  for (const r of b.recipes) for (const i of r.items) { try { convertUnit(1, i.unit as Unit, found.find((f) => f.id === i.ingredientId)!.unit as Unit); } catch { throw new HttpError(422, `Unit ${i.unit} is not compatible with the stock unit of that ingredient`); } }
  await db.$transaction(async (tx) => {
    await tx.recipe.deleteMany({ where: { productId: p.id } });
    for (const r of b.recipes) {
      if (r.variantId && !p.variants.some((v) => v.id === r.variantId)) throw new HttpError(422, 'Invalid variant');
      await tx.recipe.create({ data: { productId: p.id, variantId: r.variantId, items: { create: r.items } } });
    }
    await audit(c, 'recipe.update', 'Product', p.id, {}, tx);
  });
  return summary(p.id, c.businessId);
});
