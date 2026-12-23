import { z } from 'zod';
import { route } from '@/lib/api';
import { transferStock } from '@/lib/services/inventory';
export const POST = route({ perm: 'inventory.manage', body: z.object({ toBranchId: z.string().uuid(), ingredientId: z.string().uuid(), quantity: z.coerce.number().positive(), fromBranchId: z.string().uuid().optional() }) },
  (c, b) => transferStock(c, { fromBranchId: b.fromBranchId && c.can('report.all') ? b.fromBranchId : c.branchId, toBranchId: b.toBranchId, ingredientId: b.ingredientId, quantity: b.quantity }));
