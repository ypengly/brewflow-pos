import { z } from 'zod';
import { route } from '@/lib/api';
import { mergeOrders } from '@/lib/services/tables';
export const POST = route({ perm: 'order.manage_tables', body: z.object({ sourceOrderId: z.string().uuid() }) }, (c, b) => mergeOrders(c, c.params.id, b.sourceOrderId));
