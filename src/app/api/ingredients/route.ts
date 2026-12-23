import { ingBody } from '@/lib/shared';
import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'inventory.read' }, (c) => db.ingredient.findMany({ where: { businessId: c.businessId, active: true }, orderBy: { name: 'asc' } }));
export const POST = route({ perm: 'inventory.manage', body: ingBody }, (c, b) => db.ingredient.create({ data: { ...b, businessId: c.businessId } }));
