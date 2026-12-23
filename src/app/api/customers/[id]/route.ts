import { custBody } from '@/lib/shared';
import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'order.create' }, async (c) => {
  const cu = await db.customer.findFirst({ where: { id: c.params.id, businessId: c.businessId }, include: { loyalty: { orderBy: { createdAt: 'desc' }, take: 50 }, orders: { where: { status: { in: ['PAID', 'REFUNDED'] } }, orderBy: { createdAt: 'desc' }, take: 20, include: { items: { select: { nameSnapshot: true, quantity: true } } } } } });
  if (!cu) throw new HttpError(404, 'Customer not found');
  const fav = new Map<string, number>(); cu.orders.forEach((o) => o.items.forEach((i) => fav.set(i.nameSnapshot, (fav.get(i.nameSnapshot) ?? 0) + i.quantity)));
  return { ...cu, points: cu.points, storeCredit: Number(cu.storeCredit), lifetimeSpend: Number(cu.lifetimeSpend), favourites: [...fav].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n) };
});
export const PATCH = route({ perm: 'customer.manage', body: custBody.partial() }, async (c, b) => { const r = await db.customer.updateMany({ where: { id: c.params.id, businessId: c.businessId }, data: { ...b, phone: b.phone || undefined, email: b.email || undefined } }); if (!r.count) throw new HttpError(404, 'Not found'); });
export const POST = route({ perm: 'discount.approve', body: z.object({ kind: z.enum(['points', 'credit']), amount: z.coerce.number(), reason: z.string().min(3) }) }, async (c, b) => {
  // manual loyalty/store-credit adjustment (manager only, always logged)
  return db.$transaction(async (tx) => {
    const cu = await tx.customer.findFirst({ where: { id: c.params.id, businessId: c.businessId } }); if (!cu) throw new HttpError(404, 'Not found');
    if (b.kind === 'points') {
      const n = Math.trunc(b.amount); if (cu.points + n < 0) throw new Error('Insufficient loyalty points');
      await tx.customer.update({ where: { id: cu.id }, data: { points: { increment: n } } });
      await tx.loyaltyTransaction.create({ data: { customerId: cu.id, type: 'ADJUST', points: n, note: b.reason } });
    } else {
      if (Number(cu.storeCredit) + b.amount < 0) throw new Error('Insufficient store credit');
      await tx.customer.update({ where: { id: cu.id }, data: { storeCredit: { increment: b.amount } } });
    }
    await tx.auditLog.create({ data: { businessId: c.businessId, userId: c.userId, action: `customer.adjust_${b.kind}`, entity: 'Customer', entityId: cu.id, meta: { amount: b.amount, reason: b.reason } } });
  });
});
