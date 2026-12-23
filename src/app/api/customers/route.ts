import { custBody } from '@/lib/shared';
import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'order.create' }, async (c) => {
  const q = new URL(c.req.url).searchParams.get('q')?.trim();
  return db.customer.findMany({ where: { businessId: c.businessId, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }, { email: { contains: q, mode: 'insensitive' } }] } : {}) }, orderBy: { updatedAt: 'desc' }, take: 50 });
});
export const POST = route({ perm: 'customer.manage', body: custBody }, (c, b) => db.customer.create({ data: { ...b, phone: b.phone || null, email: b.email || null, businessId: c.businessId } }));
