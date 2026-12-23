import { db, Tx } from './db';
export async function audit(ctx: { businessId?: string | null; branchId?: string | null; userId?: string | null },
  action: string, entity: string, entityId?: string | null, meta?: Record<string, unknown>, tx?: Tx) {
  const c = tx ?? db;
  await c.auditLog.create({ data: { businessId: ctx.businessId ?? null, branchId: ctx.branchId ?? null, userId: ctx.userId ?? null, action, entity, entityId: entityId ?? null, meta: (meta ?? {}) as object } });
}
