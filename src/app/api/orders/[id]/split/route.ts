import { z } from 'zod';
import { route } from '@/lib/api';
import { splitOrder } from '@/lib/services/tables';
export const POST = route({ perm: 'order.manage_tables', body: z.object({ itemIds: z.array(z.string().uuid()).min(1) }) }, (c, b) => splitOrder(c, c.params.id, b.itemIds));
