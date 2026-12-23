import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
const S = z.object({ name: z.string().min(1).max(60), nameKm: z.string().max(60).optional(), sort: z.coerce.number().int().optional(), active: z.boolean().optional() });
export const GET = route({ perm: 'menu.read' }, (c) => db.category.findMany({ where: { businessId: c.businessId }, orderBy: [{ sort: 'asc' }, { name: 'asc' }] }));
export const POST = route({ perm: 'menu.manage', body: S }, (c, b) => db.category.create({ data: { ...b, businessId: c.businessId } }));
