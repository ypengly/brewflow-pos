import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'order.read' }, async (c) => {
  const tables = await db.cafeTable.findMany({ where: { branchId: c.branchId }, orderBy: { label: 'asc' }, include: { orders: { where: { status: { in: ['OPEN', 'HELD'] } }, select: { id: true, number: true, total: true, createdAt: true, status: true, approval: true, assistRequested: true, billRequested: true, user: { select: { name: true } } } } } });
  return tables.map((t) => ({ ...t, orders: t.orders.map((o) => ({ ...o, total: Number(o.total) })) }));
});
export const POST = route({ perm: 'order.manage_tables', body: z.object({ label: z.string().min(1).max(20), seats: z.coerce.number().int().min(1).max(40).default(2), x: z.coerce.number().int().default(0), y: z.coerce.number().int().default(0) }) },
  (c, b) => db.cafeTable.create({ data: { ...b, branchId: c.branchId } }));
