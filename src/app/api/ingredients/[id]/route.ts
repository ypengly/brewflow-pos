import { ingBody } from '@/lib/shared';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const PATCH = route({ perm: 'inventory.manage', body: ingBody.partial() }, async (c, b) => { const r = await db.ingredient.updateMany({ where: { id: c.params.id, businessId: c.businessId }, data: b }); if (!r.count) throw new HttpError(404, 'Not found'); });
