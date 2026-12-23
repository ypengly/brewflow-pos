import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { canTransition } from '@/lib/domain/kds';
import { branchChannel, publish } from '@/lib/events';
export const PATCH = route({ perm: 'kds.update', body: z.object({ status: z.enum(['ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED']) }) }, async (c, b) => {
  const t = await db.kitchenTicket.findFirst({ where: { id: c.params.id, branchId: c.branchId } });
  if (!t) throw new HttpError(404, 'Ticket not found');
  if ((c.role === 'BARISTA' && t.station !== 'BARISTA') || (c.role === 'KITCHEN' && t.station !== 'KITCHEN')) throw new HttpError(403, 'This ticket belongs to another station');
  if (!canTransition(t.status, b.status)) throw new Error(`Cannot move ticket from ${t.status} to ${b.status}`);
  await db.$transaction(async (tx) => {
    await tx.kitchenTicket.update({ where: { id: t.id }, data: { status: b.status, ...(b.status === 'PREPARING' ? { startedAt: new Date() } : {}), ...(b.status === 'READY' ? { readyAt: new Date() } : {}) } });
    if (b.status === 'READY') await tx.kitchenTicketItem.updateMany({ where: { ticketId: t.id }, data: { ready: true } });
  });
  publish(branchChannel(c.branchId), 'ticket', { id: t.id, status: b.status });
});
