import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { orderSchema, paymentSchema } from '@/lib/schemas';
import { createOrder, payOrder } from '@/lib/services/orders';
import { authorizeDiscounts } from '@/lib/services/guards';
/**
 * Offline sync. Each queued sale carries a client-generated idempotency key (clientRequestId), so retries after a flaky
 * connection never create duplicates. Totals are recomputed here from current server prices, and the response tells the
 * client what the server actually confirmed; the client must only mark a sale "confirmed" from this acknowledgement.
 */
export const POST = route({ perm: 'order.create', limit: [30, 60_000], body: z.object({ sales: z.array(z.object({ order: orderSchema.extend({ clientRequestId: z.string().min(8).max(64) }), payments: z.array(paymentSchema).max(6).optional(), offlineAt: z.coerce.date().optional() })).min(1).max(50) }) }, async (c, b) => {
  const results = [];
  for (const s of b.sales) {
    const id = s.order.clientRequestId;
    try {
      await authorizeDiscounts(c, s.order, s.order.items, s.order.managerPin);
      const { managerPin, ...input } = s.order;
      const r = await createOrder(c, { ...input, hold: false });
      let paid = false;
      if (s.payments?.length) { if (!c.can('payment.process')) throw new Error('Not allowed to take payment'); const p = await payOrder(c, r.order.id, s.payments); paid = !!('alreadyPaid' in p && p.alreadyPaid) || !!('paid' in p && p.paid); }
      const o = await db.order.findUniqueOrThrow({ where: { id: r.order.id } });
      results.push({ clientRequestId: id, status: r.duplicate ? 'duplicate' : 'synced', orderId: o.id, number: o.number, serverTotal: Number(o.total), paid });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed';
      const conflict = /unavailable|Invalid size|not available|Insufficient|requires at least|allows at most/.test(msg);
      results.push({ clientRequestId: id, status: conflict ? 'conflict' : 'error', error: msg });
    }
  }
  return { results };
});
