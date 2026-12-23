import { stationFilter } from '@/lib/shared';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/services/orders';
import { isDelayed } from '@/lib/domain/kds';
export const GET = route({ perm: 'kds.view' }, async (c) => {
  const station = stationFilter(c.role, new URL(c.req.url).searchParams.get('station'));
  const s = await getSettings(db, c.businessId);
  const tickets = await db.kitchenTicket.findMany({
    where: { branchId: c.branchId, station, status: { in: ['NEW', 'ACCEPTED', 'PREPARING', 'READY'] }, order: { status: { notIn: ['CANCELLED', 'HELD'] }, approval: { in: ['NOT_REQUIRED', 'APPROVED'] } } },
    include: { items: { orderBy: { name: 'asc' } }, order: { select: { number: true, type: true, notes: true, source: true, table: { select: { label: true } } } } }, orderBy: { createdAt: 'asc' },
  });
  return tickets.map((t) => ({ id: t.id, station: t.station, status: t.status, createdAt: t.createdAt, startedAt: t.startedAt, readyAt: t.readyAt, orderNumber: t.order.number, label: t.order.table?.label ? `Table ${t.order.table.label}` : t.order.type === 'DELIVERY' ? 'Delivery' : 'Takeaway', source: t.order.source, orderNotes: t.order.notes, delayed: isDelayed(t.createdAt, t.status, s.delayAlertMinutes), items: t.items }));
});
