import { z } from 'zod';
import { route } from '@/lib/api';
import { paymentSchema } from '@/lib/schemas';
import { payOrder } from '@/lib/services/orders';
export const POST = route({ perm: 'payment.process', limit: [60, 60_000], body: z.object({ payments: z.array(paymentSchema).min(1).max(6), allowPartial: z.boolean().optional() }) },
  (c, b) => payOrder(c, c.params.id, b.payments, { allowPartial: b.allowPartial }));
