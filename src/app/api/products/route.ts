import { productBody } from '@/lib/shared';
import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
import { money } from '@/lib/schemas';
export const GET = route({ perm: 'menu.read' }, async (c) => {
  const q = new URL(c.req.url).searchParams.get('q')?.trim();
  return db.product.findMany({
    where: { businessId: c.businessId, active: true, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { sku: { contains: q, mode: 'insensitive' } }, { barcode: q }] } : {}) },
    include: { category: true, variants: true, modifierGroups: { include: { group: true } } }, orderBy: { name: 'asc' }, take: 300,
  });
});
export const POST = route({ perm: 'menu.manage', body: productBody }, async (c, b) => {
  const cat = await db.category.findFirst({ where: { id: b.categoryId, businessId: c.businessId } });
  if (!cat) throw new HttpError(404, 'Category not found');
  const { variants, modifierGroupIds, ...rest } = b;
  const p = await db.product.create({ data: { ...rest, businessId: c.businessId, variants: { create: (variants ?? []).map((v, i) => ({ ...v, sort: i })) }, modifierGroups: { create: (modifierGroupIds ?? []).map((groupId, i) => ({ groupId, sort: i })) } } });
  await audit(c, 'product.create', 'Product', p.id, { name: p.name });
  return p;
});
