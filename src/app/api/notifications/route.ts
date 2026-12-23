import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({}, async (c) => {
  const where = { businessId: c.businessId, OR: [{ branchId: c.branchId }, { branchId: null }] };
  return { unread: await db.notification.count({ where: { ...where, read: false } }), items: await db.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30 }) };
});
export const PATCH = route({ body: z.object({ ids: z.array(z.string().uuid()).optional() }) }, (c, b) => db.notification.updateMany({ where: { businessId: c.businessId, branchId: c.branchId, ...(b.ids ? { id: { in: b.ids } } : {}) }, data: { read: true } }));
