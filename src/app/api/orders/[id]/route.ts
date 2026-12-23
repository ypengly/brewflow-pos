import { orderInclude } from '@/lib/shared';
import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { itemSchema } from '@/lib/schemas';
import { addItems } from '@/lib/services/orders';
import { authorizeDiscounts } from '@/lib/services/guards';
export const GET = route({ perm: 'order.read' }, async (c) => {
  const o = await db.order.findFirst({ where: { id: c.params.id, businessId: c.businessId }, include: { ...orderInclude, tickets: { include: { items: true } } } });
  if (!o) throw new HttpError(404, 'Order not found'); return o;
});
export const PATCH = route({ perm: 'order.create', body: z.object({ items: z.array(itemSchema).min(1).max(50), managerPin: z.string().optional() }) }, async (c, b) => {
  await authorizeDiscounts(c, {}, b.items, b.managerPin);
  const o = await addItems(c, c.params.id, b.items);
  return { id: o.id, total: Number(o.total) };
});
