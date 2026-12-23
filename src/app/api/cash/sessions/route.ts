import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'report.branch' }, (c) => db.cashSession.findMany({ where: { register: { branchId: c.branchId } }, orderBy: { openedAt: 'desc' }, take: 60, include: { register: true } }));
