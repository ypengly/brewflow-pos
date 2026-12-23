import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const PATCH = route({ perm: 'menu.manage', body: z.object({ name: z.string().min(1).optional(), nameKm: z.string().optional(), sort: z.coerce.number().int().optional(), active: z.boolean().optional() }) },
  async (c, b) => { const r = await db.category.updateMany({ where: { id: c.params.id, businessId: c.businessId }, data: b }); if (!r.count) throw new HttpError(404, 'Not found'); });
export const DELETE = route({ perm: 'menu.manage' }, async (c) => {
  const n = await db.product.count({ where: { categoryId: c.params.id, businessId: c.businessId, active: true } });
  if (n) throw new HttpError(422, 'Category still has products. Move or archive them first');
  await db.category.updateMany({ where: { id: c.params.id, businessId: c.businessId }, data: { active: false } });
});
