import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const PATCH = route({ perm: 'order.manage_tables', body: z.object({ label: z.string().min(1).max(20).optional(), seats: z.coerce.number().int().min(1).optional(), x: z.coerce.number().int().optional(), y: z.coerce.number().int().optional(), status: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'WAITING_PAYMENT', 'CLEANING']).optional() }) },
  async (c, b) => { const r = await db.cafeTable.updateMany({ where: { id: c.params.id, branchId: c.branchId }, data: b }); if (!r.count) throw new HttpError(404, 'Table not found'); });
export const DELETE = route({ perm: 'branch.manage' }, async (c) => {
  if (await db.order.count({ where: { tableId: c.params.id, status: { in: ['OPEN', 'HELD'] } } })) throw new Error('Table has open orders');
  if (await db.order.count({ where: { tableId: c.params.id } })) throw new Error('Table has order history; rename or reserve it instead');
  await db.cafeTable.deleteMany({ where: { id: c.params.id, branchId: c.branchId } });
});
