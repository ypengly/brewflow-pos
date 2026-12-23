import { toCents } from './money';
export type Method = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'QR' | 'KHQR' | 'STORE_CREDIT';
export interface PaymentInput { method: Method; amount: number; tendered?: number; reference?: string }
export interface PaymentResult extends PaymentInput { status: 'VERIFIED' | 'PENDING'; changeCents: number; appliedCents: number }

/** Manual-verification methods are never auto-verified: staff must confirm (or a real provider webhook must). */
export const NEEDS_VERIFICATION: Method[] = ['BANK_TRANSFER', 'QR', 'KHQR'];

export function settlePayments(totalCents: number, inputs: PaymentInput[], opts: { allowPartial?: boolean; confirmed?: boolean } = {}) {
  if (!inputs.length) throw new Error('At least one payment is required');
  let remaining = totalCents; const results: PaymentResult[] = [];
  for (const p of inputs) {
    const amt = toCents(p.amount);
    if (amt <= 0) throw new Error('Payment amount must be positive');
    let applied = Math.min(amt, remaining); let change = 0;
    if (p.method === 'CASH') {
      const tendered = toCents(p.tendered ?? p.amount);
      if (tendered < amt) throw new Error('Cash tendered is less than amount');
      applied = Math.min(amt, remaining); change = tendered - applied;
    } else if (amt > remaining) throw new Error('Non-cash payment exceeds the amount due');
    const needs = NEEDS_VERIFICATION.includes(p.method);
    if (needs && !p.reference) throw new Error(`${p.method} payments require a reference number`);
    results.push({ ...p, status: needs && !opts.confirmed ? 'PENDING' : 'VERIFIED', changeCents: change, appliedCents: applied });
    remaining -= applied;
  }
  const paid = remaining === 0;
  if (!paid && !opts.allowPartial) throw new Error('Payment is less than the total due');
  const allVerified = results.every((r) => r.status === 'VERIFIED');
  return { results, remainingCents: remaining, fullyPaid: paid && allVerified };
}

export function expectedCash(opening: number, cashIn: number, cashRefunds: number) {
  return toCents(opening) + toCents(cashIn) - toCents(cashRefunds);
}
export function closeSession(opening: number, cashIn: number, cashRefunds: number, counted: number) {
  const expected = expectedCash(opening, cashIn, cashRefunds);
  const c = toCents(counted);
  return { expectedCents: expected, countedCents: c, discrepancyCents: c - expected };
}
