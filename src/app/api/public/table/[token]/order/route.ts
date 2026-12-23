import { z } from 'zod';
import { publicRoute, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { itemSchema } from '@/lib/schemas';
import { createOrder, getSettings } from '@/lib/services/orders';
const body = z.object({ items: z.array(itemSchema.omit({ discountType: true, discountValue: true })).min(1).max(30), notes: z.string().max(300).optional(), clientRequestId: z.string().min(8).max(64) });
/** Customer self-order. Prices are always computed server-side; customers cannot set discounts or customers. */
export const POST = publicRoute({ body, limit: [8, 60_000] }, async (_r, b, p) => {
  const t = await db.cafeTable.findUnique({ where: { qrToken: p.token }, include: { branch: true } });
  if (!t || !t.branch.active) throw new HttpError(404, 'Table not found');
  const s = await getSettings(db, t.branch.businessId);
  if (!s.qrOrderingEnabled) throw new HttpError(403, 'QR ordering is not enabled');
  const pending = s.qrRequireApproval;
  const r = await createOrder({ businessId: t.branch.businessId, branchId: t.branchId, userId: null },
    { type: 'DINE_IN', tableId: t.id, items: b.items, notes: b.notes, clientRequestId: `qr-${b.clientRequestId}`, source: 'QR' },
    { approval: pending ? 'PENDING' : 'NOT_REQUIRED', releaseToKitchen: !pending && !s.qrPayFirst });
  await db.notification.create({ data: { businessId: t.branch.businessId, branchId: t.branchId, type: pending ? 'QR_APPROVAL' : 'QR_ORDER', message: `${pending ? 'QR order awaiting approval' : 'New QR order'} · Table ${t.label} · ${r.order.number}` } });
  const o = await db.order.findUniqueOrThrow({ where: { id: r.order.id }, select: { accessToken: true, number: true, total: true, approval: true } });
  return { orderToken: o.accessToken, number: o.number, total: Number(o.total), needsApproval: o.approval === 'PENDING', payFirst: s.qrPayFirst };
});
