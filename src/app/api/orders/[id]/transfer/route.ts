import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
/** Transfer an open order to another cashier/manager in the same branch. */
export const POST = route({ perm: 'order.manage_tables', body: z.object({ userId: z.string().uuid() }) }, async (c, b) => {
  const target = await db.user.findFirst({ where: { id: b.userId, businessId: c.businessId, active: true, role: { in: ['CASHIER', 'MANAGER', 'OWNER'] }, OR: [{ branchId: c.branchId }, { role: 'OWNER' }] } });
  if (!target) throw new HttpError(404, 'Staff member not found in this branch');
  const r = await db.order.updateMany({ where: { id: c.params.id, businessId: c.businessId, branchId: c.branchId, status: { in: ['OPEN', 'HELD'] } }, data: { userId: target.id } });
  if (!r.count) throw new HttpError(404, 'Open order not found');
  await audit(c, 'order.transfer', 'Order', c.params.id, { to: target.id });
});
