'use client';
import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, CheckCircle2, ChefHat, Clock } from 'lucide-react';
import clsx from 'clsx';
import { api, toastError, useFetch } from '@/lib/client';
import { useUI } from '@/lib/store';
import { Empty } from '@/components/ui';

interface Ticket { id: string; station: 'BARISTA' | 'KITCHEN'; status: 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY'; createdAt: string; orderNumber: string; label: string; source: string; orderNotes?: string; delayed: boolean; items: { id: string; name: string; quantity: number; detail?: string; notes?: string; ready: boolean }[] }
const NEXT: Record<string, { to: string; label: string }> = { NEW: { to: 'ACCEPTED', label: 'Accept' }, ACCEPTED: { to: 'PREPARING', label: 'Start' }, PREPARING: { to: 'READY', label: 'Ready' }, READY: { to: 'SERVED', label: 'Served / picked up' } };
const COLOR: Record<string, string> = { NEW: '#2563eb', ACCEPTED: '#7c3aed', PREPARING: '#d97706', READY: '#16a34a' };

function beep() { try { const c = new AudioContext(); const o = c.createOscillator(); const g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.setValueAtTime(0.15, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.5); o.start(); o.stop(c.currentTime + 0.5); } catch { /* audio blocked until user interaction */ } }

export default function KDS() {
  const { me, branchId } = useUI(); const fixed = me?.role === 'BARISTA' ? 'BARISTA' : me?.role === 'KITCHEN' ? 'KITCHEN' : null;
  const [station, setStation] = useState<string>('ALL'); const [sound, setSound] = useState(true); const [sort, setSort] = useState<'old' | 'new'>('old'); const [, tick] = useState(0);
  const { data, reload, error } = useFetch<Ticket[]>(`/api/kds/tickets?station=${fixed ?? station}`, { poll: 5000 }); const seen = useRef<Set<string> | null>(null);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { // realtime push; polling above is the fallback
    if (!branchId) return; const es = new EventSource(`/api/kds/stream?branchId=${branchId}`); es.addEventListener('ticket', () => reload()); es.addEventListener('order', () => reload()); return () => es.close();
  }, [branchId, reload]);
  useEffect(() => { if (!data) return; const ids = new Set(data.map((t) => t.id)); if (seen.current && sound && data.some((t) => !seen.current!.has(t.id))) beep(); seen.current = ids; }, [data, sound]);
  const act = async (t: Ticket) => { try { await api(`/api/kds/tickets/${t.id}`, { method: 'PATCH', body: { status: NEXT[t.status].to } }); reload(); } catch (e) { toastError(e); } };
  const toggle = async (id: string, ready: boolean) => { try { await api(`/api/kds/items/${id}`, { method: 'PATCH', body: { ready } }); reload(); } catch (e) { toastError(e); } };
  const list = [...(data ?? [])].sort((a, b) => (sort === 'old' ? 1 : -1) * (+new Date(a.createdAt) - +new Date(b.createdAt)));
  const mins = (d: string) => Math.max(0, Math.floor((Date.now() - +new Date(d)) / 1000)); const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return <div className="p-3 md:p-4 min-h-[calc(100vh-57px)]" style={{ background: 'var(--bg)' }}>
    <div className="flex flex-wrap items-center gap-2 mb-3"><ChefHat /><h1 className="text-xl font-extrabold mr-2">Kitchen display</h1>
      {!fixed && ['ALL', 'BARISTA', 'KITCHEN'].map((s) => <button key={s} onClick={() => setStation(s)} className={clsx('btn', station === s && 'btn-primary')}>{s === 'ALL' ? 'Overview' : s === 'BARISTA' ? 'Barista' : 'Kitchen'}</button>)}
      <div className="flex-1" /><button className="btn" onClick={() => setSort(sort === 'old' ? 'new' : 'old')}>{sort === 'old' ? 'Oldest first' : 'Newest first'}</button><button className="btn" onClick={() => { setSound(!sound); if (!sound) beep(); }}>{sound ? <Bell size={16} /> : <BellOff size={16} />}</button></div>
    {error && <div className="text-red-600 text-sm mb-2">{error}</div>}
    {!list.length ? <Empty>No active tickets. New orders appear here instantly.</Empty> : <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">{list.map((t) => { const s = mins(t.createdAt); return (
      <div key={t.id} className={clsx('card overflow-hidden pop', t.delayed && 'ring-2 ring-red-500')} style={{ borderTop: `6px solid ${t.delayed ? '#dc2626' : COLOR[t.status]}` }}>
        <div className="p-3 flex items-start justify-between"><div><div className="font-extrabold text-lg">{t.label}</div><div className="text-xs muted">{t.orderNumber} · {t.station.toLowerCase()} {t.source === 'QR' && '· QR'}</div></div>
          <div className="text-right"><div className={clsx('font-mono font-bold flex items-center gap-1 justify-end', t.delayed && 'text-red-600')}><Clock size={14} />{fmt(s)}</div><div className="text-[11px] font-bold" style={{ color: COLOR[t.status] }}>{t.status}{t.delayed && ' · DELAYED'}</div></div></div>
        <div className="px-3 pb-2 space-y-2">{t.items.map((i) => <button key={i.id} onClick={() => toggle(i.id, !i.ready)} className={clsx('w-full text-left rounded-lg p-2 border', i.ready && 'opacity-50 line-through')} style={{ borderColor: 'var(--line)' }}>
          <div className="font-bold flex items-center gap-2"><span className="chip">{i.quantity}×</span>{i.name}{i.ready && <CheckCircle2 size={16} className="text-green-600" />}</div>{i.detail && <div className="text-xs muted mt-0.5">{i.detail}</div>}{i.notes && <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 mt-0.5">⚠ {i.notes}</div>}</button>)}
          {t.orderNotes && <div className="text-xs italic muted">Order note: {t.orderNotes}</div>}</div>
        <button className="btn btn-primary w-full !rounded-none !min-h-12" style={{ background: COLOR[t.status] }} onClick={() => act(t)}>{NEXT[t.status].label}</button></div>); })}</div>}
  </div>;
}
