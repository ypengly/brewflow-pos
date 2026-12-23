import { z } from 'zod';
import { route } from '@/lib/api';
import { verifyPayment } from '@/lib/services/orders';
/** Manual verification of bank/QR/KHQR payments by authorized staff (nothing here is auto-verified). */
export const POST = route({ perm: 'payment.verify', body: z.object({ ok: z.boolean() }) }, (c, b) => verifyPayment(c, c.params.id, b.ok));
