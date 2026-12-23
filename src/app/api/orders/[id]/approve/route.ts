import { z } from 'zod';
import { route } from '@/lib/api';
import { approveOrder } from '@/lib/services/orders';
export const POST = route({ perm: 'order.create', body: z.object({ approve: z.boolean() }) }, (c, b) => approveOrder(c, c.params.id, b.approve));
