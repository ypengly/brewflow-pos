import { z } from 'zod';
import { route, overrideBy } from '@/lib/api';
import { refundOrder } from '@/lib/services/orders';
export const POST = route({ perm: 'refund.process', body: z.object({ amount: z.coerce.number().positive(), method: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'QR', 'KHQR', 'STORE_CREDIT']), reason: z.string().min(3).max(200), restock: z.boolean().optional(), managerPin: z.string().optional() }) }, async (c, b) => {
  const approvedBy = await overrideBy(c, b.managerPin, 'refund.approve');
  const { managerPin, ...p } = b;
  const r = await refundOrder(c, c.params.id, { ...p, approvedBy });
  return { id: r.id };
});
