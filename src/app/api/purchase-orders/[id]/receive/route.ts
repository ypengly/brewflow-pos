import { z } from 'zod';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { Prisma } from '@prisma/client';
import { applyMovement } from '@/lib/services/inventory';
import { audit } from '@/lib/audit';
/** Goods receiving; supports partial deliveries. Over-receiving a line is rejected. */
export const POST = route({ perm: 'inventory.manage', body: z.object({ invoiceNo: z.string().max(60).optional(), lines: z.array(z.object({ itemId: z.string().uuid(), quantity: z.coerce.number().positive(), batchNo: z.string().optional(), expiresAt: z.coerce.date().optional() })).min(1) }) }, async (c, b) => {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${c.params.id} FOR UPDATE`;
    const po = await tx.purchaseOrder.findFirst({ where: { id: c.params.id, branchId: c.branchId, supplier: { businessId: c.businessId } }, include: { items: true } });
    if (!po) throw new HttpError(404, 'Purchase order not found');
    if (['RECEIVED', 'CANCELLED', 'DRAFT'].includes(po.status)) throw new Error(`Order is ${po.status.toLowerCase()} and cannot receive goods`);
    for (const l of b.lines) {
      const it = po.items.find((i) => i.id === l.itemId); if (!it) throw new HttpError(422, 'Line does not belong to this order');
      if (Number(it.received) + l.quantity > Number(it.quantity) * 1.0001) throw new Error('Cannot receive more than ordered');
      await applyMovement(tx, { branchId: c.branchId, ingredientId: it.ingredientId, type: 'RECEIVE', quantity: l.quantity, reason: `Goods received ${po.number}`, userId: c.userId, businessId: c.businessId, unitCost: Number(it.unitCost), batchNo: l.batchNo, expiresAt: l.expiresAt, refType: 'PO', refId: po.id });
      await tx.purchaseItem.update({ where: { id: it.id }, data: { received: { increment: new Prisma.Decimal(l.quantity) } } });
    }
    const fresh = await tx.purchaseItem.findMany({ where: { purchaseId: po.id } });
    const done = fresh.every((i) => Number(i.received) >= Number(i.quantity) - 0.0001);
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: done ? 'RECEIVED' : 'PARTIAL', invoiceNo: b.invoiceNo ?? po.invoiceNo } });
    await audit(c, 'po.receive', 'PurchaseOrder', po.id, { done }, tx);
    return { status: done ? 'RECEIVED' : 'PARTIAL' };
  });
});
