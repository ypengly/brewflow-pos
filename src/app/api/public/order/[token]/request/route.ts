import { z } from 'zod';
import { publicRoute, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { branchChannel, publish } from '@/lib/events';
export const POST = publicRoute({ body: z.object({ kind: z.enum(['assist', 'bill']) }), limit: [6, 60_000] }, async (_r, b, p) => {
  const o = await db.order.findUnique({ where: { accessToken: p.token }, include: { table: true } });
  if (!o || !o.table) throw new HttpError(404, 'Order not found');
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: o.id }, data: b.kind === 'assist' ? { assistRequested: true } : { billRequested: true } });
    if (b.kind === 'bill') await tx.cafeTable.update({ where: { id: o.table!.id }, data: { status: 'WAITING_PAYMENT' } });
    await tx.notification.create({ data: { businessId: o.businessId, branchId: o.branchId, type: b.kind === 'bill' ? 'BILL_REQUEST' : 'ASSIST_REQUEST', message: `${b.kind === 'bill' ? 'Bill requested' : 'Assistance requested'} · Table ${o.table!.label}` } });
  });
  publish(branchChannel(o.branchId), 'order', { id: o.id });
});
