import { z } from 'zod';
import { route } from '@/lib/api';
import { moveOrderToTable } from '@/lib/services/tables';
export const POST = route({ perm: 'order.manage_tables', body: z.object({ tableId: z.string().uuid() }) }, (c, b) => moveOrderToTable(c, c.params.id, b.tableId));
