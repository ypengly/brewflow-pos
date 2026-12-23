import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { Prisma } from '@prisma/client';
export const GET = route({ perm: 'inventory.read' }, (c) => db.purchaseOrder.findMany({ where: { branchId: c.branchId, supplier: { businessId: c.businessId } }, include: { supplier: true, items: true }, orderBy: { createdAt: 'desc' }, take: 100 }));
export const POST = route({ perm: 'purchase.manage', body: z.object({ supplierId: z.string().uuid(), items: z.array(z.object({ ingredientId: z.string().uuid(), quantity: z.coerce.number().positive(), unitCost: z.coerce.number().min(0) })).min(1), status: z.enum(['DRAFT', 'ORDERED']).default('ORDERED') }) }, async (c, b) => {
  const sup = await db.supplier.findFirst({ where: { id: b.supplierId, businessId: c.businessId } }); if (!sup) throw new HttpError(404, 'Supplier not found');
  const count = await db.ingredient.count({ where: { id: { in: b.items.map((i) => i.ingredientId) }, businessId: c.businessId } });
  if (count !== new Set(b.items.map((i) => i.ingredientId)).size) throw new HttpError(422, 'Unknown ingredient');
  const total = b.items.reduce((s, i) => s + i.quantity * i.unitCost, 0);
  return db.purchaseOrder.create({ data: { branchId: c.branchId, supplierId: b.supplierId, status: b.status, number: `PO-${Date.now().toString(36).toUpperCase()}`, total: new Prisma.Decimal(Math.round(total * 100) / 100), items: { create: b.items } } });
});
