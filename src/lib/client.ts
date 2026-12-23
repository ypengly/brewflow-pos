'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useUI } from './store';

export class ApiError extends Error { constructor(public status: number, message: string, public issues?: { path: string; message: string }[]) { super(message); } }
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const branch = useUI.getState().branchId;
  const res = await fetch(path, { method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'), headers: { ...(opts.form ? {} : { 'Content-Type': 'application/json' }), ...(branch ? { 'x-branch-id': branch } : {}) }, body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/api/auth')) window.location.href = '/login';
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Request failed', data.issues);
  return data as T;
}
/** Minimal data hook: loads on mount / when deps change, exposes reload, optional polling. */
export function useFetch<T = any>(path: string | null, opts: { poll?: number } = {}) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(!!path);
  const branch = useUI((s) => s.branchId); const alive = useRef(true);
  const load = useCallback(async () => { if (!path) return; try { const d = await api<T>(path); if (alive.current) { setData(d); setError(null); } } catch (e) { if (alive.current) setError((e as Error).message); } finally { if (alive.current) setLoading(false); } }, [path, branch]);
  useEffect(() => { alive.current = true; load(); const i = opts.poll ? setInterval(load, opts.poll) : undefined; return () => { alive.current = false; if (i) clearInterval(i); }; }, [load, opts.poll]);
  return { data, error, loading, reload: load, setData };
}
export const money = (v: number | string | null | undefined, cur = 'USD', rate = 4100) => cur === 'KHR' ? `${(Math.round((Number(v ?? 0) * rate) / 100) * 100).toLocaleString('en-US')}៛` : `$${Number(v ?? 0).toFixed(2)}`;
import { t as tr } from './i18n';
export const useT = () => { const lang = useUI((s) => s.lang); return (k: string, en?: string) => tr(lang, k, en); };
export function toastError(e: unknown) { useUI.getState().toast((e as Error).message ?? 'Something went wrong', 'err'); }
export function newId() { return (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`); }
