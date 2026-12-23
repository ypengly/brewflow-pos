import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { releaseToKitchen } from '@/lib/services/orders';
export const POST = route({ perm: 'order.create' }, (c) => db.$transaction(async (tx) => {
  const o = await tx.order.findFirst({ where: { id: c.params.id, businessId: c.businessId, branchId: c.branchId, status: 'HELD' } });
  if (!o) throw new HttpError(404, 'Held order not found');
  await tx.order.update({ where: { id: o.id }, data: { status: 'OPEN', userId: c.userId } });
  if (o.tableId && o.type === 'DINE_IN') await tx.cafeTable.update({ where: { id: o.tableId }, data: { status: 'OCCUPIED' } });
  await releaseToKitchen(tx, o.id);
  return { id: o.id };
}));
