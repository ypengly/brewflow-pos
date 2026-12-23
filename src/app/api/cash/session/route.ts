import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { sessionTotals } from '@/lib/services/cash';
import { audit } from '@/lib/audit';
export const GET = route({ perm: 'cash.manage' }, async (c) => {
  const s = await db.cashSession.findFirst({ where: { userId: c.userId, status: 'OPEN', register: { branchId: c.branchId } }, include: { register: true } });
  const registers = await db.cashRegister.findMany({ where: { branchId: c.branchId } });
  return { session: s && { ...s, openingBalance: Number(s.openingBalance), totals: await sessionTotals(s.id) }, registers };
});
export const POST = route({ perm: 'cash.manage', body: z.object({ openingBalance: z.coerce.number().min(0), registerId: z.string().uuid().optional() }) }, async (c, b) => {
  const reg = b.registerId ? await db.cashRegister.findFirst({ where: { id: b.registerId, branchId: c.branchId } }) : await db.cashRegister.findFirst({ where: { branchId: c.branchId } });
  if (!reg) throw new Error('No register configured for this branch');
  if (await db.cashSession.findFirst({ where: { userId: c.userId, status: 'OPEN' } })) throw new Error('You already have an open cash session');
  if (await db.cashSession.findFirst({ where: { registerId: reg.id, status: 'OPEN' } })) throw new Error('This register is already open by another cashier');
  const s = await db.cashSession.create({ data: { registerId: reg.id, userId: c.userId, openingBalance: b.openingBalance } });
  await audit(c, 'cash.open', 'CashSession', s.id, { openingBalance: b.openingBalance });
  return { id: s.id };
});
