import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { sessionTotals, closeSession, fromCents } from '@/lib/services/cash';
import { audit } from '@/lib/audit';
/** Shift closing: expected cash vs counted cash, discrepancy and the full shift report. Managers may close any session in their branch. */
export const POST = route({ perm: 'cash.manage', body: z.object({ countedCash: z.coerce.number().min(0), notes: z.string().max(300).optional(), sessionId: z.string().uuid().optional() }) }, async (c, b) => {
  const where = b.sessionId && c.can('discount.approve') ? { id: b.sessionId } : { userId: c.userId };
  const s = await db.cashSession.findFirst({ where: { ...where, status: 'OPEN', register: { branchId: c.branchId } } });
  if (!s) throw new HttpError(404, 'No open cash session');
  const pending = await db.payment.count({ where: { sessionId: s.id, status: 'PENDING' } });
  if (pending) throw new Error(`${pending} payment(s) still await verification. Verify or reject them before closing`);
  const t = await sessionTotals(s.id);
  const r = closeSession(Number(s.openingBalance), t.cashIn, t.cashRefunds, b.countedCash);
  await db.cashSession.update({ where: { id: s.id }, data: { status: 'CLOSED', closedAt: new Date(), expectedCash: fromCents(r.expectedCents), countedCash: b.countedCash, discrepancy: fromCents(r.discrepancyCents), notes: b.notes } });
  await audit(c, 'cash.close', 'CashSession', s.id, { expected: fromCents(r.expectedCents), counted: b.countedCash, discrepancy: fromCents(r.discrepancyCents) });
  return { ...t, openedAt: s.openedAt, closedAt: new Date(), opening: Number(s.openingBalance), expectedCash: fromCents(r.expectedCents), countedCash: b.countedCash, discrepancy: fromCents(r.discrepancyCents) };
});
