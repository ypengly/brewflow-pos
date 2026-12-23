import { describe, it, expect } from 'vitest';
import { settlePayments, closeSession } from '@/lib/domain/payments';

describe('payments', () => {
  it('cash change', () => {
    const r = settlePayments(935, [{ method: 'CASH', amount: 9.35, tendered: 10 }]);
    expect(r.results[0].changeCents).toBe(65); expect(r.fullyPaid).toBe(true);
  });
  it('rejects short cash tender', () => expect(() => settlePayments(935, [{ method: 'CASH', amount: 9.35, tendered: 5 }])).toThrow());
  it('split payment cash + card', () => {
    const r = settlePayments(1000, [{ method: 'CASH', amount: 4, tendered: 5 }, { method: 'CARD', amount: 6, reference: '1234' }]);
    expect(r.remainingCents).toBe(0); expect(r.fullyPaid).toBe(true);
  });
  it('KHQR is NOT auto-verified and needs reference', () => {
    expect(() => settlePayments(500, [{ method: 'KHQR', amount: 5 }])).toThrow(/reference/);
    const r = settlePayments(500, [{ method: 'KHQR', amount: 5, reference: 'TXN1' }]);
    expect(r.results[0].status).toBe('PENDING'); expect(r.fullyPaid).toBe(false);
    const ok = settlePayments(500, [{ method: 'KHQR', amount: 5, reference: 'TXN1' }], { confirmed: true });
    expect(ok.fullyPaid).toBe(true);
  });
  it('rejects underpayment unless partial allowed', () => {
    expect(() => settlePayments(1000, [{ method: 'CARD', amount: 5, reference: 'x' }])).toThrow();
    expect(settlePayments(1000, [{ method: 'CARD', amount: 5, reference: 'x' }], { allowPartial: true }).remainingCents).toBe(500);
  });
  it('rejects overpayment by non-cash', () => expect(() => settlePayments(500, [{ method: 'CARD', amount: 9, reference: 'x' }])).toThrow());
});

describe('cash register closing', () => {
  it('computes expected cash and discrepancy', () => {
    const r = closeSession(100, 250.5, 10, 339);
    expect(r.expectedCents).toBe(34050); expect(r.discrepancyCents).toBe(-150);
  });
});
