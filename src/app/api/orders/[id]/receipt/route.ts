import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { buildReceipt } from '@/lib/services/receipt';
export const GET = route({ perm: 'order.read' }, async (c) => {
  const o = await db.order.findFirst({ where: { id: c.params.id, businessId: c.businessId }, select: { id: true } });
  if (!o) throw new HttpError(404, 'Order not found'); return buildReceipt(o.id);
});
/** Create (or reuse) an unguessable public link for sending a digital receipt. */
export const POST = route({ perm: 'order.read' }, async (c) => {
  const o = await db.order.findFirst({ where: { id: c.params.id, businessId: c.businessId } });
  if (!o) throw new HttpError(404, 'Order not found');
  const token = o.accessToken ?? crypto.randomUUID();
  if (!o.accessToken) await db.order.update({ where: { id: o.id }, data: { accessToken: token } });
  return { url: `${process.env.APP_URL ?? 'http://localhost:3000'}/r/${token}` };
});
