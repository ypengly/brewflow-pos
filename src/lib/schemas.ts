import { z } from 'zod';
export const money = z.coerce.number().min(0).max(1_000_000);
export const discount = { discountType: z.enum(['PERCENT', 'FIXED']).nullish(), discountValue: z.coerce.number().min(0).nullish() };
export const itemSchema = z.object({
  productId: z.string().uuid(), variantId: z.string().uuid().nullish(), quantity: z.coerce.number().int().min(1).max(99),
  modifierIds: z.array(z.string().uuid()).max(30).default([]), notes: z.string().max(300).optional(), ...discount,
});
export const orderSchema = z.object({
  type: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).default('TAKEAWAY'), tableId: z.string().uuid().nullish(), customerId: z.string().uuid().nullish(),
  notes: z.string().max(500).optional(), items: z.array(itemSchema).min(1).max(100), ...discount,
  pointsToRedeem: z.coerce.number().int().min(0).optional(), hold: z.boolean().optional(), clientRequestId: z.string().min(8).max(64).optional(), managerPin: z.string().max(12).optional(),
});
export const paymentSchema = z.object({
  method: z.enum(['CASH', 'CARD', 'BANK_TRANSFER', 'QR', 'KHQR', 'STORE_CREDIT']), amount: money, tendered: money.optional(), reference: z.string().max(80).optional(),
});
