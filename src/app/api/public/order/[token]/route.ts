import { publicRoute, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = publicRoute({ limit: [120, 60_000] }, async (_r, _b, p) => {
  const o = await db.order.findUnique({ where: { accessToken: p.token }, include: { items: { include: { modifiers: true } }, tickets: { select: { station: true, status: true } }, table: { select: { label: true } } } });
  if (!o) throw new HttpError(404, 'Order not found');
  const st = o.tickets.map((t) => t.status);
  const stage = o.status === 'CANCELLED' ? 'CANCELLED' : o.approval === 'PENDING' ? 'WAITING_APPROVAL' : !st.length ? 'RECEIVED' : st.every((x) => x === 'SERVED') ? 'SERVED' : st.every((x) => ['READY', 'SERVED'].includes(x)) ? 'READY' : st.some((x) => x === 'PREPARING') ? 'PREPARING' : 'RECEIVED';
  return { number: o.number, table: o.table?.label, stage, paid: o.status === 'PAID', total: Number(o.total), billRequested: o.billRequested, assistRequested: o.assistRequested, items: o.items.map((i) => ({ name: i.nameSnapshot, qty: i.quantity, total: Number(i.lineTotal), mods: i.modifiers.map((m) => m.name) })) };
});
