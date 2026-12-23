import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { audit } from '@/lib/audit';
const ROLES = ['OWNER', 'MANAGER', 'CASHIER', 'BARISTA', 'KITCHEN'] as const;
export const GET = route({ perm: 'user.manage' }, async (c) => db.user.findMany({ where: { businessId: c.businessId }, select: { id: true, name: true, email: true, role: true, branchId: true, active: true, createdAt: true }, orderBy: { name: 'asc' } }));
export const POST = route({ perm: 'user.manage', body: z.object({
  name: z.string().min(1).max(80), email: z.string().email(), password: z.string().min(8).max(100), role: z.enum(ROLES), branchId: z.string().uuid().nullish(), pin: z.string().regex(/^\d{4,8}$/).optional(), phone: z.string().optional(),
}) }, async (c, b) => {
  if (b.role === 'OWNER' && c.role !== 'OWNER') throw new HttpError(403, 'Only an owner can create owners');
  if (b.branchId && !(await db.branch.findFirst({ where: { id: b.branchId, businessId: c.businessId } }))) throw new HttpError(404, 'Branch not found');
  const u = await db.user.create({ data: { name: b.name, email: b.email.toLowerCase(), role: b.role, businessId: c.businessId, branchId: b.branchId ?? null, passwordHash: await hashPassword(b.password), pin: b.pin ? await hashPassword(b.pin) : null, employee: { create: { phone: b.phone } } } });
  await audit(c, 'user.create', 'User', u.id, { role: b.role });
  return { id: u.id };
});
