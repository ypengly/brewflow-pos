import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const POST = route({ perm: 'order.create' }, async (c) => {
  const o = await db.order.findFirst({ where: { id: c.params.id, businessId: c.businessId, branchId: c.branchId, status: 'OPEN' }, include: { tickets: true } });
  if (!o) throw new HttpError(404, 'Open order not found');
  if (o.tickets.length) throw new Error('Order was already sent to the kitchen and cannot be put on hold');
  await db.order.update({ where: { id: o.id }, data: { status: 'HELD' } });
});
