'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Bell, Receipt, Users } from 'lucide-react';
import clsx from 'clsx';
import { api, money, toastError, useFetch } from '@/lib/client';
import { can, useUI } from '@/lib/store';
import { Badge, Field, Modal, Page } from '@/components/ui';

const COLORS: Record<string, string> = { AVAILABLE: '#16a34a', OCCUPIED: '#dc2626', RESERVED: '#7c3aed', WAITING_PAYMENT: '#d97706', CLEANING: '#2563eb' };
const STATUSES = ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'WAITING_PAYMENT', 'CLEANING'];
export default function Tables() {
  const { me } = useUI(); const { data, reload } = useFetch<any[]>('/api/tables', { poll: 8000 }); const [add, setAdd] = useState(false); const [f, setF] = useState({ label: '', seats: '2' }); const [qr, setQr] = useState<{ label: string; url: string; dataUrl: string } | null>(null); const [sel, setSel] = useState<any>(null);
  const manage = can(me, 'order.manage_tables');
  const setStatus = async (id: string, status: string) => { try { await api(`/api/tables/${id}`, { method: 'PATCH', body: { status } }); reload(); setSel(null); } catch (e) { toastError(e); } };
  return <Page title="Tables" actions={<>{manage && <button className="btn btn-primary" onClick={() => setAdd(true)}>+ Add table</button>}</>}>
    <div className="flex gap-3 flex-wrap mb-4 text-xs">{STATUSES.map((s) => <span key={s} className="flex items-center gap-1"><i className="w-3 h-3 rounded-full" style={{ background: COLORS[s] }} />{s.replace('_', ' ').toLowerCase()}</span>)}</div>
    <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">{data?.map((t) => { const o = t.orders[0]; return (
      <button key={t.id} onClick={() => setSel(t)} className="card p-3 text-left hover:shadow-md transition relative" style={{ borderLeft: `6px solid ${COLORS[t.status]}` }}>
        <div className="flex justify-between"><div className="text-2xl font-extrabold">{t.label}</div><span className="muted text-xs flex items-center gap-1"><Users size={12} />{t.seats}</span></div>
        <div className="text-xs font-semibold" style={{ color: COLORS[t.status] }}>{t.status.replace('_', ' ')}</div>
        {o && <div className="mt-2 text-sm"><div className="font-bold">{money(o.total)}</div><div className="muted text-xs">{o.number}{o.approval === 'PENDING' && ' · needs approval'}</div></div>}
        {t.orders.some((x: any) => x.assistRequested || x.billRequested) && <Bell size={16} className="absolute top-3 right-10 text-amber-600 animate-bounce" />}
      </button>); })}</div>
    <Modal open={!!sel} onClose={() => setSel(null)} title={`Table ${sel?.label ?? ''}`}>{sel && <div className="space-y-3">
      {sel.orders.map((o: any) => <div key={o.id} className="card p-3 flex items-center justify-between"><div><b>{o.number}</b> <Badge>{o.status}</Badge>{o.approval === 'PENDING' && <Badge tone="warn">Awaiting approval</Badge>}{o.billRequested && <Badge tone="warn">Bill requested</Badge>}{o.assistRequested && <Badge tone="warn">Needs help</Badge>}<div className="text-xs muted">{money(o.total)} · {o.user?.name ?? 'Self-order'}</div></div><Link className="btn btn-primary" href={`/orders?focus=${o.id}`}><Receipt size={14} />Open</Link></div>)}
      {!sel.orders.length && <Link className="btn btn-primary w-full" href="/pos">Start new order in POS</Link>}
      <div><div className="label">Set status</div><div className="flex gap-1 flex-wrap">{STATUSES.map((s) => <button key={s} className={clsx('btn !min-h-9', sel.status === s && 'btn-primary')} onClick={() => setStatus(sel.id, s)}>{s.replace('_', ' ')}</button>)}</div></div>
      <button className="btn w-full" onClick={async () => { try { setQr(await api(`/api/tables/${sel.id}/qr`)); } catch (e) { toastError(e); } }}>Show table QR code</button></div>}</Modal>
    <Modal open={add} onClose={() => setAdd(false)} title="Add table"><div className="grid grid-cols-2 gap-3"><Field label="Label / number"><input className="input" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field><Field label="Seats"><input className="input" type="number" value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })} /></Field><button className="btn btn-primary col-span-2" onClick={async () => { try { await api('/api/tables', { body: { label: f.label, seats: +f.seats } }); setAdd(false); setF({ label: '', seats: '2' }); reload(); } catch (e) { toastError(e); } }}>Create</button></div></Modal>
    <Modal open={!!qr} onClose={() => setQr(null)} title={`QR · Table ${qr?.label}`}>{qr && <div className="text-center print-area"><img src={qr.dataUrl} alt="QR" className="mx-auto w-64 h-64" /><div className="font-bold mt-2">Scan to order · Table {qr.label}</div><div className="text-xs muted break-all">{qr.url}</div><button className="btn btn-primary mt-3 no-print" onClick={() => window.print()}>Print</button></div>}</Modal>
  </Page>;
}
