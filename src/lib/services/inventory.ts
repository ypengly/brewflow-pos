import { Prisma } from '@prisma/client';
import { db, Tx } from '../db';
import { HttpError } from '../api';
import { audit } from '../audit';
import { round3 } from '../domain/stock';

const D = (n: number) => new Prisma.Decimal(n);
export type MoveType = 'RECEIVE' | 'WASTE' | 'ADJUSTMENT' | 'COUNT' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'RETURN';
export interface MoveInput { branchId: string; ingredientId: string; type: MoveType; quantity: number; reason: string; userId: string; businessId: string; unitCost?: number; batchNo?: string; expiresAt?: Date; refType?: string; refId?: string }

/** Single choke-point for every manual stock change: validated, atomic, reasoned, audited. */
export async function applyMovement(tx: Tx, m: MoveInput) {
  if (!m.reason || m.reason.trim().length < 3) throw new Error('A reason is required for every inventory change');
  const ing = await tx.ingredient.findFirst({ where: { id: m.ingredientId, businessId: m.businessId } });
  if (!ing) throw new HttpError(404, 'Ingredient not found');
  const cur = await tx.inventory.findUnique({ where: { branchId_ingredientId: { branchId: m.branchId, ingredientId: m.ingredientId } } });
  const curQty = Number(cur?.quantity ?? 0);
  let delta: number;
  if (m.type === 'COUNT') delta = round3(m.quantity - curQty); // quantity = counted amount
  else if (['WASTE', 'TRANSFER_OUT'].includes(m.type)) delta = -Math.abs(m.quantity);
  else if (['RECEIVE', 'TRANSFER_IN', 'RETURN'].includes(m.type)) delta = Math.abs(m.quantity);
  else delta = m.quantity; // signed ADJUSTMENT
  if (['WASTE', 'TRANSFER_OUT'].includes(m.type) && curQty + delta < 0) throw new Error('Insufficient stock for this movement');
  if (m.type === 'RECEIVE' && m.unitCost != null) {
    const total = (await tx.inventory.aggregate({ where: { ingredientId: m.ingredientId }, _sum: { quantity: true } }))._sum.quantity;
    const onHand = Math.max(0, Number(total ?? 0));
    const avg = onHand > 0 ? (onHand * Number(ing.unitCost) + delta * m.unitCost) / (onHand + delta) : m.unitCost;
    await tx.ingredient.update({ where: { id: ing.id }, data: { unitCost: D(Math.round(avg * 10000) / 10000) } });
  }
  const inv = await tx.inventory.upsert({
    where: { branchId_ingredientId: { branchId: m.branchId, ingredientId: m.ingredientId } },
    create: { branchId: m.branchId, ingredientId: m.ingredientId, quantity: D(delta) }, update: { quantity: { increment: D(delta) } },
  });
  if (m.type === 'RECEIVE') await tx.inventoryBatch.create({ data: { inventoryId: inv.id, batchNo: m.batchNo ?? `B${Date.now().toString(36).toUpperCase()}`, quantity: D(delta), unitCost: D(m.unitCost ?? Number(ing.unitCost)), expiresAt: m.expiresAt } });
  await tx.inventoryMovement.create({ data: { branchId: m.branchId, ingredientId: m.ingredientId, type: m.type, quantity: D(delta), balanceAfter: inv.quantity, reason: m.reason, refType: m.refType, refId: m.refId, userId: m.userId } });
  if (Number(inv.quantity) <= Number(ing.reorderLevel) && curQty > Number(ing.reorderLevel))
    await tx.notification.create({ data: { businessId: m.businessId, branchId: m.branchId, type: 'LOW_STOCK', message: `Low stock: ${ing.name} (${Number(inv.quantity)} ${ing.unit.toLowerCase()} left)` } });
  await audit({ businessId: m.businessId, branchId: m.branchId, userId: m.userId }, `inventory.${m.type.toLowerCase()}`, 'Ingredient', m.ingredientId, { delta, reason: m.reason }, tx);
  return { delta, balance: Number(inv.quantity) };
}

export async function transferStock(a: { businessId: string; userId: string }, p: { fromBranchId: string; toBranchId: string; ingredientId: string; quantity: number }) {
  if (p.fromBranchId === p.toBranchId) throw new Error('Source and destination branch must differ');
  const n = await db.branch.count({ where: { id: { in: [p.fromBranchId, p.toBranchId] }, businessId: a.businessId } });
  if (n !== 2) throw new HttpError(404, 'Branch not found');
  return db.$transaction(async (tx) => {
    const t = await tx.stockTransfer.create({ data: { fromBranchId: p.fromBranchId, toBranchId: p.toBranchId, ingredientId: p.ingredientId, quantity: D(p.quantity) } });
    const base = { ingredientId: p.ingredientId, quantity: p.quantity, userId: a.userId, businessId: a.businessId, refType: 'TRANSFER', refId: t.id };
    await applyMovement(tx, { ...base, branchId: p.fromBranchId, type: 'TRANSFER_OUT', reason: `Transfer to branch ${p.toBranchId.slice(0, 4)}` });
    await applyMovement(tx, { ...base, branchId: p.toBranchId, type: 'TRANSFER_IN', reason: `Transfer from branch ${p.fromBranchId.slice(0, 4)}` });
    return t;
  });
}
export { round3 };
