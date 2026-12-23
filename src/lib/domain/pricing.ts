import { toCents } from './money';

export type DiscountType = 'PERCENT' | 'FIXED';
export interface ModifierDef { id: string; groupId: string; name: string; priceDelta: number; active?: boolean }
export interface GroupDef { id: string; name: string; required: boolean; minSelect: number; maxSelect: number; modifiers: ModifierDef[] }
export interface PricedLineInput {
  basePrice: number; variantDelta?: number; quantity: number;
  selected: ModifierDef[]; discountType?: DiscountType | null; discountValue?: number | null;
}
export interface PricedLine { unitCents: number; grossCents: number; discountCents: number; totalCents: number }

export class ValidationError extends Error {}

/** Validate a modifier selection against group rules (required / min / max). */
export function validateSelection(groups: GroupDef[], selectedIds: string[]): ModifierDef[] {
  const picked: ModifierDef[] = [];
  const allowed = new Map<string, ModifierDef>();
  groups.forEach((g) => g.modifiers.filter((m) => m.active !== false).forEach((m) => allowed.set(m.id, m)));
  const unique = Array.from(new Set(selectedIds));
  for (const id of unique) {
    const m = allowed.get(id);
    if (!m) throw new ValidationError(`Modifier ${id} is not available for this product`);
    picked.push(m);
  }
  for (const g of groups) {
    const n = picked.filter((m) => m.groupId === g.id).length;
    const min = g.required ? Math.max(1, g.minSelect) : g.minSelect;
    if (n < min) throw new ValidationError(`"${g.name}" requires at least ${min} selection(s)`);
    if (n > g.maxSelect) throw new ValidationError(`"${g.name}" allows at most ${g.maxSelect} selection(s)`);
  }
  return picked;
}

export function discountCents(baseCents: number, type?: DiscountType | null, value?: number | null): number {
  if (!type || value == null || value <= 0) return 0;
  const d = type === 'PERCENT' ? Math.round((baseCents * Math.min(value, 100)) / 100) : toCents(value);
  return Math.min(d, baseCents);
}

export function priceLine(i: PricedLineInput): PricedLine {
  const unit = toCents(i.basePrice) + toCents(i.variantDelta ?? 0) + i.selected.reduce((s, m) => s + toCents(m.priceDelta), 0);
  const gross = unit * i.quantity;
  const disc = discountCents(gross, i.discountType, i.discountValue);
  return { unitCents: unit, grossCents: gross, discountCents: disc, totalCents: gross - disc };
}

export interface OrderTotalsInput {
  lines: PricedLine[]; discountType?: DiscountType | null; discountValue?: number | null;
  taxRatePercent: number; taxInclusive: boolean; pointsDiscountCents?: number;
}
export interface OrderTotals { subtotal: number; discount: number; tax: number; total: number }

/** Returns cents. Order-level discount applies after line discounts; tax after discounts. */
export function priceOrder(i: OrderTotalsInput): OrderTotals {
  const lineNet = i.lines.reduce((s, l) => s + l.totalCents, 0);
  const lineDisc = i.lines.reduce((s, l) => s + l.discountCents, 0);
  const subtotal = lineNet + lineDisc;
  let orderDisc = discountCents(lineNet, i.discountType, i.discountValue);
  orderDisc = Math.min(lineNet, orderDisc + (i.pointsDiscountCents ?? 0));
  const taxable = lineNet - orderDisc;
  let tax: number; let total: number;
  if (i.taxInclusive) { tax = Math.round(taxable - taxable / (1 + i.taxRatePercent / 100)); total = taxable; }
  else { tax = Math.round((taxable * i.taxRatePercent) / 100); total = taxable + tax; }
  return { subtotal, discount: lineDisc + orderDisc, tax, total };
}

/** Is the happy-hour window active at the given local HH:MM time? Supports overnight windows. */
export function isHappyHour(start?: string | null, end?: string | null, now = new Date(), tzOffsetMinutes = 7 * 60): boolean {
  if (!start || !end) return false;
  const local = new Date(now.getTime() + (tzOffsetMinutes + now.getTimezoneOffset()) * 60000);
  const m = local.getHours() * 60 + local.getMinutes();
  const [sh, sm] = start.split(':').map(Number); const [eh, em] = end.split(':').map(Number);
  const s = sh * 60 + sm; const e = eh * 60 + em;
  return s <= e ? m >= s && m < e : m >= s || m < e;
}
