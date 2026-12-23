/**
 * Realtime hub (Server-Sent Events). Single-instance in-memory pub/sub; clients also poll every few seconds
 * as a fallback, so it works on serverless where instances don't share memory. For multi-instance realtime,
 * replace publish() with Supabase Realtime / Redis pub-sub.
 */
type Listener = (e: { type: string; data?: unknown }) => void;
const g = globalThis as unknown as { __bfListeners?: Map<string, Set<Listener>> };
const listeners: Map<string, Set<Listener>> = (g.__bfListeners ??= new Map<string, Set<Listener>>());
export function subscribe(channel: string, fn: Listener) {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel)!.add(fn);
  return () => listeners.get(channel)?.delete(fn);
}
export const publish = (channel: string, type: string, data?: unknown) => listeners.get(channel)?.forEach((fn) => fn({ type, data }));
export const branchChannel = (branchId: string) => `branch:${branchId}`;
