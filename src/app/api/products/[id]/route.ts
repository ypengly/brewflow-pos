import { productBody } from '@/lib/shared';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
export const GET = route({ perm: 'menu.read' }, async (c) => {
  const p = await db.product.findFirst({ where: { id: c.params.id, businessId: c.businessId }, include: { variants: true, modifierGroups: true, branchPrices: true } });
  if (!p) throw new HttpError(404, 'Product not found'); return p;
});
export const PATCH = route({ perm: 'menu.manage', body: productBody.partial() }, async (c, b) => {
  const p = await db.product.findFirst({ where: { id: c.params.id, businessId: c.businessId } });
  if (!p) throw new HttpError(404, 'Product not found');
  const { variants, modifierGroupIds, ...rest } = b;
  await db.$transaction(async (tx) => {
    await tx.product.update({ where: { id: p.id }, data: rest });
    if (modifierGroupIds) { await tx.productModifierGroup.deleteMany({ where: { productId: p.id } }); await tx.productModifierGroup.createMany({ data: modifierGroupIds.map((groupId, sort) => ({ productId: p.id, groupId, sort })) }); }
    if (variants) { // keep ids of existing variants referenced by recipes: match by name, update delta, add new
      const ex = await tx.productVariant.findMany({ where: { productId: p.id } });
      for (const [i, v] of variants.entries()) { const m = ex.find((e) => e.name === v.name); if (m) await tx.productVariant.update({ where: { id: m.id }, data: { priceDelta: v.priceDelta, sort: i } }); else await tx.productVariant.create({ data: { productId: p.id, ...v, sort: i } }); }
    }
  });
  await audit(c, 'product.update', 'Product', p.id, rest);
});
export const DELETE = route({ perm: 'menu.manage' }, async (c) => { // soft delete keeps history intact
  const r = await db.product.updateMany({ where: { id: c.params.id, businessId: c.businessId }, data: { active: false } }); if (!r.count) throw new HttpError(404, 'Not found');
});
