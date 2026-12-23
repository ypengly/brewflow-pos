'use client';
import { openDB, DBSchema, IDBPDatabase } from 'idb';

export interface QueuedSale { clientRequestId: string; createdAt: string; order: Record<string, unknown>; payments?: Record<string, unknown>[]; status: 'pending' | 'syncing' | 'conflict' | 'error'; error?: string; attempts: number; total: number }
interface Schema extends DBSchema { menu: { key: string; value: { key: string; branchId: string; data: unknown; savedAt: string } }; queue: { key: string; value: QueuedSale } }
let dbp: Promise<IDBPDatabase<Schema>> | null = null;
const db = () => (dbp ??= openDB<Schema>('brewflow', 1, { upgrade(d) { d.createObjectStore('menu', { keyPath: 'key' }); d.createObjectStore('queue', { keyPath: 'clientRequestId' }); } }));

export const saveMenu = async (branchId: string, data: unknown) => (await db()).put('menu', { key: branchId, branchId, data, savedAt: new Date().toISOString() });
export const loadMenu = async (branchId: string) => (await (await db()).get('menu', branchId)) ?? null;
export const enqueue = async (s: Omit<QueuedSale, 'status' | 'attempts'>) => (await db()).put('queue', { ...s, status: 'pending', attempts: 0 });
export const listQueue = async () => (await db()).getAll('queue');
export const pendingCount = async () => (await listQueue()).filter((q) => q.status !== 'conflict').length + (await listQueue()).filter((q) => q.status === 'conflict').length;
export const removeQueued = async (id: string) => (await db()).delete('queue', id);

/**
 * Push queued sales. A sale is only removed once the server acknowledges it (synced or duplicate);
 * conflicts (item unavailable, price rule violations) stay in the queue for a human to review.
 */
let flushing = false;
export async function flushQueue(post: (body: unknown) => Promise<{ results: { clientRequestId: string; status: string; error?: string; number?: string }[] }>) {
  if (flushing) return { synced: 0, failed: 0 }; flushing = true; let synced = 0, failed = 0;
  try {
    const d = await db(); const items = (await d.getAll('queue')).filter((q) => q.status === 'pending' || q.status === 'error');
    for (let i = 0; i < items.length; i += 10) {
      const batch = items.slice(i, i + 10);
      try {
        const res = await post({ sales: batch.map((b) => ({ order: b.order, payments: b.payments, offlineAt: b.createdAt })) });
        for (const r of res.results) {
          const q = batch.find((b) => b.clientRequestId === r.clientRequestId); if (!q) continue;
          if (r.status === 'synced' || r.status === 'duplicate') { await d.delete('queue', q.clientRequestId); synced++; }
          else { await d.put('queue', { ...q, status: r.status === 'conflict' ? 'conflict' : 'error', error: r.error, attempts: q.attempts + 1 }); failed++; }
        }
      } catch { break; } // still offline / server unreachable: keep everything queued
    }
  } finally { flushing = false; }
  return { synced, failed };
}
