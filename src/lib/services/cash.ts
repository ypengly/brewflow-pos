import { db } from '../db';
import { closeSession } from '../domain/payments';
import { fromCents, toCents } from '../domain/money';

export async function sessionTotals(sessionId: string) {
  const [pay, ref, s] = await Promise.all([
    db.payment.findMany({ where: { sessionId, status: 'VERIFIED' }, select: { method: true, amount: true } }),
    db.refund.findMany({ where: { sessionId }, select: { method: true, amount: true } }),
    db.cashSession.findUniqueOrThrow({ where: { id: sessionId } }),
  ]);
  const byMethod: Record<string, number> = {};
  pay.forEach((p) => { byMethod[p.method] = (byMethod[p.method] ?? 0) + Number(p.amount); });
  const cashIn = byMethod.CASH ?? 0;
  const cashRefunds = ref.filter((r) => r.method === 'CASH').reduce((x, r) => x + Number(r.amount), 0);
  const expectedCents = closeSession(Number(s.openingBalance), cashIn, cashRefunds, 0).expectedCents;
  return { byMethod, cashIn, cashRefunds, refunds: ref.reduce((x, r) => x + Number(r.amount), 0), expectedCash: fromCents(expectedCents), orders: await db.order.count({ where: { payments: { some: { sessionId } }, status: 'PAID' } }) };
}
export { closeSession, toCents, fromCents };
