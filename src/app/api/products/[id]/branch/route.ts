import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
/** Branch-specific price / availability override. */
export const PUT = route({ perm: 'menu.manage', body: z.object({ price: z.coerce.number().min(0).nullish(), available: z.boolean().default(true) }) }, async (c, b) => {
  const p = await db.product.findFirst({ where: { id: c.params.id, businessId: c.businessId } }); if (!p) throw new HttpError(404, 'Not found');
  return db.branchProduct.upsert({ where: { branchId_productId: { branchId: c.branchId, productId: p.id } }, create: { branchId: c.branchId, productId: p.id, price: b.price ?? null, available: b.available }, update: { price: b.price ?? null, available: b.available } });
});
