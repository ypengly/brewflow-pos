import { db } from '../db';
export async function buildReceipt(orderId: string) {
  const o = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { modifiers: true } }, payments: { where: { status: 'VERIFIED' } }, table: true, customer: { select: { name: true, points: true } }, user: { select: { name: true } }, branch: { include: { business: { include: { settings: true } } } } } });
  const s = o.branch.business.settings!;
  return {
    business: o.branch.business.name, branch: o.branch.name, address: o.branch.address, phone: o.branch.phone, header: s.receiptHeader, footer: s.receiptFooter, khrRate: Number(s.khrRate),
    number: o.number, date: o.paidAt ?? o.createdAt, status: o.status, type: o.type, table: o.table?.label ?? null, cashier: o.user?.name ?? 'Self-order', customer: o.customer?.name ?? null, loyaltyPoints: o.customer?.points ?? null,
    items: o.items.map((i) => ({ name: i.nameSnapshot, qty: i.quantity, unit: Number(i.unitPrice), total: Number(i.lineTotal), discount: Number(i.lineDiscount), notes: i.notes, mods: i.modifiers.map((m) => m.name) })),
    subtotal: Number(o.subtotal), discount: Number(o.discountTotal), tax: Number(o.taxTotal), total: Number(o.total),
    payments: o.payments.map((p) => ({ method: p.method, amount: Number(p.amount), tendered: p.tendered ? Number(p.tendered) : null, change: p.change ? Number(p.change) : null, reference: p.reference })),
  };
}
