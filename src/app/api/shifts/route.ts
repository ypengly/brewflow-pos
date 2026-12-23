import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'shift.manage' }, async (c) => {
  const mine = await db.shift.findFirst({ where: { employee: { userId: c.userId }, clockOut: null } });
  const list = c.can('user.manage') ? await db.shift.findMany({ where: { branchId: c.branchId }, orderBy: { clockIn: 'desc' }, take: 100, include: { employee: { include: { user: { select: { name: true, role: true } } } } } }) : [];
  return { active: mine, list };
});
export const POST = route({ perm: 'shift.manage', body: z.object({ action: z.enum(['in', 'out']) }) }, async (c, b) => {
  const emp = await db.employee.upsert({ where: { userId: c.userId }, create: { userId: c.userId }, update: {} });
  const open = await db.shift.findFirst({ where: { employeeId: emp.id, clockOut: null } });
  if (b.action === 'in') { if (open) throw new Error('Already clocked in'); return db.shift.create({ data: { employeeId: emp.id, branchId: c.branchId } }); }
  if (!open) throw new Error('Not clocked in');
  return db.shift.update({ where: { id: open.id }, data: { clockOut: new Date() } });
});
