import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const PATCH = route({ perm: 'branch.manage', body: z.object({ name: z.string().min(1).max(80).optional(), address: z.string().max(200).optional(), phone: z.string().max(30).optional(), active: z.boolean().optional() }) },
  async (c, b) => { const r = await db.branch.updateMany({ where: { id: c.params.id, businessId: c.businessId }, data: b }); if (!r.count) throw new HttpError(404, 'Branch not found'); });
