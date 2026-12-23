import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'report.branch' }, (c) => db.expense.findMany({ where: { businessId: c.businessId, branchId: c.branchId }, orderBy: { spentAt: 'desc' }, take: 100 }));
export const POST = route({ perm: 'report.branch', body: z.object({ category: z.string().min(1).max(40), amount: z.coerce.number().positive(), note: z.string().max(200).optional(), spentAt: z.coerce.date().optional() }) },
  (c, b) => db.expense.create({ data: { ...b, businessId: c.businessId, branchId: c.branchId } }));
