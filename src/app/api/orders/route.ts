import { orderInclude } from '@/lib/shared';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { orderSchema } from '@/lib/schemas';
import { createOrder } from '@/lib/services/orders';
import { authorizeDiscounts } from '@/lib/services/guards';

export const GET = route({ perm: 'order.read' }, async (c) => {
  const sp = new URL(c.req.url).searchParams;
  const status = sp.get('status'); const from = sp.get('from'); const tableId = sp.get('tableId');
  const start = from ? new Date(from) : new Date(Date.now() - 24 * 3600_000);
  return db.order.findMany({
    where: { businessId: c.businessId, branchId: c.branchId, ...(status ? { status: status as never } : {}), ...(tableId ? { tableId } : {}), createdAt: { gte: start } },
    include: orderInclude, orderBy: { createdAt: 'desc' }, take: 200,
  });
});
export const POST = route({ perm: 'order.create', body: orderSchema }, async (c, b) => {
  await authorizeDiscounts(c, b, b.items, b.managerPin);
  if (b.pointsToRedeem && !b.customerId) throw new Error('Attach a customer to redeem points');
  const { managerPin, ...input } = b;
  const r = await createOrder({ businessId: c.businessId, branchId: c.branchId, userId: c.userId }, input);
  return { id: r.order.id, number: r.order.number, total: Number(r.order.total), duplicate: r.duplicate };
});
