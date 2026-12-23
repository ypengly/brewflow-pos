import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { applyMovement } from '@/lib/services/inventory';
export const POST = route({ perm: 'inventory.manage', body: z.object({
  ingredientId: z.string().uuid(), type: z.enum(['RECEIVE', 'WASTE', 'ADJUSTMENT', 'COUNT']), quantity: z.coerce.number(), reason: z.string().min(3).max(200),
  unitCost: z.coerce.number().min(0).optional(), batchNo: z.string().max(40).optional(), expiresAt: z.coerce.date().optional() }) },
  (c, b) => db.$transaction((tx) => applyMovement(tx, { ...b, branchId: c.branchId, userId: c.userId, businessId: c.businessId })));
