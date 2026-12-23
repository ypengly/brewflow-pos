import { db, Tx } from '../db';
import { HttpError } from '../api';
import { audit } from '../audit';
import { recalcOrder, freeTableIfIdle } from './orders';
import { branchChannel, publish } from '../events';

/** Move order items (and their kitchen ticket lines) between two orders of the same branch. */
async function moveItems(tx: Tx, fromId: string, toId: string, itemIds: string[]) {
  const to = await tx.order.findUniqueOrThrow({ where: { id: toId } });
  await tx.orderItem.updateMany({ where: { id: { in: itemIds }, orderId: fromId }, data: { orderId: toId } });
  const lines = await tx.kitchenTicketItem.findMany({ where: { orderItemId: { in: itemIds } }, include: { ticket: true } });
  for (const l of lines) {
    const t = await tx.kitchenTicket.upsert({ where: { orderId_station: { orderId: toId, station: l.ticket.station } }, create: { orderId: toId, branchId: to.branchId, station: l.ticket.station, status: l.ticket.status, startedAt: l.ticket.startedAt, readyAt: l.ticket.readyAt, createdAt: l.ticket.createdAt }, update: {} });
    if (t.id !== l.ticketId) await tx.kitchenTicketItem.update({ where: { id: l.id }, data: { ticketId: t.id } });
  }
  for (const t of await tx.kitchenTicket.findMany({ where: { orderId: fromId }, include: { _count: { select: { items: true } } } })) if (!t._count.items) await tx.kitchenTicket.delete({ where: { id: t.id } });
  await recalcOrder(tx, fromId); await recalcOrder(tx, toId);
}
const openOrder = async (tx: Tx, a: { businessId: string; branchId: string }, id: string) => {
  const o = await tx.order.findFirst({ where: { id, businessId: a.businessId, branchId: a.branchId, status: { in: ['OPEN', 'HELD'] } }, include: { payments: true } });
  if (!o) throw new HttpError(404, 'Open order not found');
  if (o.payments.some((p) => p.status !== 'FAILED')) throw new Error('Order already has payments; settle or refund it first');
  return o;
};

export async function mergeOrders(a: { businessId: string; branchId: string; userId: string }, targetId: string, sourceId: string) {
  if (targetId === sourceId) throw new Error('Cannot merge an order with itself');
  await db.$transaction(async (tx) => {
    const [t, s] = [await openOrder(tx, a, targetId), await openOrder(tx, a, sourceId)];
    const ids = (await tx.orderItem.findMany({ where: { orderId: s.id }, select: { id: true } })).map((i) => i.id);
    await moveItems(tx, s.id, t.id, ids);
    await tx.order.update({ where: { id: s.id }, data: { status: 'CANCELLED', notes: `Merged into ${t.number}` } });
    await freeTableIfIdle(tx, s.tableId, s.id);
    await audit(a, 'order.merge', 'Order', t.id, { source: s.number }, tx);
  });
  publish(branchChannel(a.branchId), 'order', {});
}

/** Split bill: move selected items to a brand-new order on the same table. */
export async function splitOrder(a: { businessId: string; branchId: string; userId: string }, orderId: string, itemIds: string[]) {
  const id = await db.$transaction(async (tx) => {
    const o = await openOrder(tx, a, orderId);
    const all = await tx.orderItem.findMany({ where: { orderId }, select: { id: true } });
    if (!itemIds.length || itemIds.length >= all.length || !itemIds.every((i) => all.some((x) => x.id === i))) throw new Error('Select some, but not all, items of this order to split');
    const b = await tx.branch.update({ where: { id: a.branchId }, data: { orderSeq: { increment: 1 } } });
    const s = await tx.businessSetting.findUniqueOrThrow({ where: { businessId: a.businessId } });
    const n = await tx.order.create({ data: { businessId: o.businessId, branchId: o.branchId, tableId: o.tableId, customerId: o.customerId, userId: o.userId, type: o.type, status: o.status, source: o.source, number: `${s.invoicePrefix}-${b.id.slice(0, 4).toUpperCase()}-${String(b.orderSeq).padStart(6, '0')}`, notes: `Split from ${o.number}` } });
    await moveItems(tx, o.id, n.id, itemIds);
    await audit(a, 'order.split', 'Order', n.id, { from: o.number }, tx);
    return n.id;
  });
  publish(branchChannel(a.branchId), 'order', {});
  return { id };
}

export async function moveOrderToTable(a: { businessId: string; branchId: string; userId: string }, orderId: string, tableId: string) {
  await db.$transaction(async (tx) => {
    const o = await openOrder(tx, a, orderId);
    const t = await tx.cafeTable.findFirst({ where: { id: tableId, branchId: a.branchId } });
    if (!t) throw new HttpError(404, 'Table not found');
    if (['OCCUPIED', 'WAITING_PAYMENT'].includes(t.status) && t.id !== o.tableId) throw new Error('Table is occupied. Merge the orders instead');
    await tx.order.update({ where: { id: o.id }, data: { tableId, type: 'DINE_IN' } });
    await tx.cafeTable.update({ where: { id: tableId }, data: { status: 'OCCUPIED' } });
    if (o.tableId && o.tableId !== tableId) await tx.cafeTable.update({ where: { id: o.tableId }, data: { status: 'CLEANING' } });
    await audit(a, 'order.move', 'Order', o.id, { to: t.label }, tx);
  });
  publish(branchChannel(a.branchId), 'order', {});
}
