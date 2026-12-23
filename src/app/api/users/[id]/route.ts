import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { audit } from '@/lib/audit';
export const PATCH = route({ perm: 'user.manage', body: z.object({
  name: z.string().min(1).optional(), role: z.enum(['OWNER', 'MANAGER', 'CASHIER', 'BARISTA', 'KITCHEN']).optional(), branchId: z.string().uuid().nullish(), active: z.boolean().optional(),
  password: z.string().min(8).optional(), pin: z.string().regex(/^\d{4,8}$/).optional() }) }, async (c, b) => {
  const u = await db.user.findFirst({ where: { id: c.params.id, businessId: c.businessId } });
  if (!u) throw new HttpError(404, 'User not found');
  if ((u.role === 'OWNER' || b.role === 'OWNER') && c.role !== 'OWNER') throw new HttpError(403, 'Only an owner can modify owners');
  if (u.id === c.userId && (b.active === false || (b.role && b.role !== u.role))) throw new HttpError(422, 'You cannot deactivate or demote yourself');
  const { password, pin, ...rest } = b;
  await db.user.update({ where: { id: u.id }, data: { ...rest, ...(password ? { passwordHash: await hashPassword(password) } : {}), ...(pin ? { pin: await hashPassword(pin) } : {}) } });
  await audit(c, 'user.update', 'User', u.id, { fields: Object.keys(b).filter((k) => k !== 'password' && k !== 'pin') });
});
