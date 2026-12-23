import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { audit } from '@/lib/audit';
export const GET = route({}, async (c) => db.branch.findMany({ where: { businessId: c.businessId }, orderBy: { createdAt: 'asc' } }));
export const POST = route({ perm: 'branch.manage', body: z.object({ name: z.string().min(1).max(80), address: z.string().max(200).optional(), phone: z.string().max(30).optional() }) },
  async (c, b) => { const br = await db.branch.create({ data: { ...b, businessId: c.businessId, registers: { create: { name: 'Main register' } } } }); await audit(c, 'branch.create', 'Branch', br.id); return br; });
