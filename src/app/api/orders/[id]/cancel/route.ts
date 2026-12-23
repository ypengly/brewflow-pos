import { z } from 'zod';
import { route, overrideBy, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { cancelOrder } from '@/lib/services/orders';
export const POST = route({ perm: 'order.create', body: z.object({ reason: z.string().min(3).max(200), managerPin: z.string().optional() }) }, async (c, b) => {
  const o = await db.order.findFirst({ where: { id: c.params.id, businessId: c.businessId, branchId: c.branchId } });
  if (!o) throw new HttpError(404, 'Order not found');
  if (o.status !== 'HELD') await overrideBy(c, b.managerPin, 'order.cancel'); // sent orders need authorization
  await cancelOrder(c, o.id, b.reason);
});
