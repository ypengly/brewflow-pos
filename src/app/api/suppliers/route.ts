import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'inventory.read' }, (c) => db.supplier.findMany({ where: { businessId: c.businessId }, orderBy: { name: 'asc' } }));
export const POST = route({ perm: 'purchase.manage', body: z.object({ name: z.string().min(1).max(100), phone: z.string().optional(), email: z.string().email().optional().or(z.literal('')), address: z.string().optional() }) },
  (c, b) => db.supplier.create({ data: { ...b, email: b.email || null, businessId: c.businessId } }));
