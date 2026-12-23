import { Ctx, overrideBy } from '../api';
import { CASHIER_MAX_DISCOUNT_PERCENT } from '../rbac';

interface DiscountLike { discountType?: 'PERCENT' | 'FIXED' | null; discountValue?: number | null }
/** Applies the discount policy: anyone with discount.apply up to the cashier ceiling; above it (or any fixed discount > $5) needs a manager PIN. */
export async function authorizeDiscounts(c: Ctx, order: DiscountLike, items: DiscountLike[], pin?: string) {
  const all = [order, ...items].filter((d) => d.discountType && (d.discountValue ?? 0) > 0);
  if (!all.length) return null;
  if (!c.can('discount.apply')) throw new (await import('../api')).HttpError(403, 'You cannot apply discounts');
  if (c.can('discount.approve')) return c.userId;
  const exceeds = all.some((d) => (d.discountType === 'PERCENT' ? (d.discountValue ?? 0) > CASHIER_MAX_DISCOUNT_PERCENT : (d.discountValue ?? 0) > 5));
  return exceeds ? overrideBy(c, pin, 'discount.approve') : c.userId;
}
