import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { branchChannel, publish } from '@/lib/events';
/** Mark one line ready; when every line is ready the ticket flips to READY automatically. */
export const PATCH = route({ perm: 'kds.update', body: z.object({ ready: z.boolean() }) }, async (c, b) => {
  const it = await db.kitchenTicketItem.findFirst({ where: { id: c.params.id, ticket: { branchId: c.branchId } }, include: { ticket: true } });
  if (!it) throw new HttpError(404, 'Item not found');
  await db.$transaction(async (tx) => {
    await tx.kitchenTicketItem.update({ where: { id: it.id }, data: { ready: b.ready } });
    const left = await tx.kitchenTicketItem.count({ where: { ticketId: it.ticketId, ready: false } });
    if (!left && ['NEW', 'ACCEPTED', 'PREPARING'].includes(it.ticket.status)) await tx.kitchenTicket.update({ where: { id: it.ticketId }, data: { status: 'READY', readyAt: new Date(), startedAt: it.ticket.startedAt ?? new Date() } });
    else if (b.ready && it.ticket.status === 'NEW') await tx.kitchenTicket.update({ where: { id: it.ticketId }, data: { status: 'PREPARING', startedAt: new Date() } });
  });
  publish(branchChannel(c.branchId), 'ticket', { id: it.ticketId });
});
