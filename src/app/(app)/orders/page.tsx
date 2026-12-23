'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Printer } from 'lucide-react';
import { api, ApiError, money, toastError, useFetch } from '@/lib/client';
import { can, useUI } from '@/lib/store';
import { Badge, Empty, Field, Modal, Page, PinPrompt, Spinner, Tabs } from '@/components/ui';

function Orders() {
  const sp = useSearchParams(); const { me, toast } = useUI(); const [tab, setTab] = useState('today'); const [open, setOpen] = useState<any>(null); const q = (sp.get('q') ?? '').toLowerCase();
  const from = tab === 'today' ? new Date(new Date().setHours(0, 0, 0, 0)).toISOString() : new Date(Date.now() - 7 * 86400000).toISOString();
  const { data, reload, loading } = useFetch<any[]>(`/api/orders?from=${from}${tab === 'open' ? '&status=OPEN' : ''}`, { poll: 10000 });
  useEffect(() => { const f = sp.get('focus'); if (f) api(`/api/orders/${f}`).then(setOpen).catch(() => {}); }, [sp]);
  const list = (data ?? []).filter((o) => !q || `${o.number} ${o.customer?.name ?? ''} ${o.table?.label ?? ''}`.toLowerCase().includes(q));
  const tone = (s: string) => (s === 'PAID' ? 'good' : s === 'CANCELLED' || s === 'REFUNDED' ? 'bad' : s === 'HELD' ? 'warn' : 'default') as 'good' | 'bad' | 'warn' | 'default';
  return <Page title="Orders" actions={null}>
    <Tabs tabs={[{ id: 'today', label: 'Today' }, { id: 'week', label: 'Last 7 days' }, { id: 'open', label: 'Open / unpaid' }]} value={tab} onChange={setTab} />
    {loading ? <Spinner /> : !list.length ? <Empty>No orders</Empty> : <div className="card overflow-auto"><table className="w-full"><thead><tr>{['Order', 'Time', 'Type', 'Table', 'Customer', 'Status', 'Total'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody>{list.map((o) => <tr key={o.id} className="cursor-pointer hover:bg-black/5 dark:hover:bg-white/5" onClick={() => setOpen(o)}><td className="td font-bold">{o.number}{o.source === 'QR' && ' 📱'}</td><td className="td">{new Date(o.createdAt).toLocaleString()}</td><td className="td">{o.type.replace('_', ' ')}</td><td className="td">{o.table?.label ?? '–'}</td><td className="td">{o.customer?.name ?? 'Guest'}</td><td className="td"><Badge tone={tone(o.status)}>{o.status}</Badge>{o.approval === 'PENDING' && <Badge tone="warn">approval</Badge>}</td><td className="td font-bold">{money(o.total)}</td></tr>)}</tbody></table></div>}
    {open && <Detail id={open.id} onClose={() => { setOpen(null); reload(); }} me={me} toast={toast} />}
  </Page>;
}
export default function Page_() { return <Suspense><Orders /></Suspense>; }

function Detail({ id, onClose, me, toast }: { id: string; onClose: () => void; me: any; toast: (m: string, k?: 'ok' | 'err') => void }) {
  const { data: o, reload } = useFetch<any>(`/api/orders/${id}`); const tables = useFetch<any[]>('/api/tables'); const [pin, setPin] = useState<null | ((p: string) => void)>(null); const [refund, setRefund] = useState(false); const [mode, setMode] = useState<'' | 'move' | 'merge' | 'split' | 'pay'>(''); const [pick, setPick] = useState<string[]>([]); const [target, setTarget] = useState('');
  const others = useFetch<any[]>(mode === 'merge' && o ? `/api/orders?tableId=${o.tableId}&status=OPEN` : null);
  async function withPin<T>(fn: (pin?: string) => Promise<T>) { try { return await fn(); } catch (e) { if (e instanceof ApiError && e.status === 403 && /manager/i.test(e.message)) return new Promise<T | void>((res) => setPin(() => (p: string) => { setPin(null); fn(p).then(res, (x) => { toastError(x); res(); }); })); throw e; } }
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reload(); } catch (e) { toastError(e); } };
  if (!o) return <Modal open onClose={onClose} title="Order"><Spinner /></Modal>;
  const pendingPay = o.payments?.filter((p: any) => p.status === 'PENDING'); const refunded = o.refunds?.reduce((s: number, r: any) => s + Number(r.amount), 0) ?? 0;
  return <Modal open onClose={onClose} title={`${o.number} · ${o.status}`} wide>
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2 text-xs muted"><span>{o.type}</span>{o.table && <span>Table {o.table.label}</span>}<span>{o.customer?.name ?? 'Guest'}</span><span>by {o.user?.name ?? 'Self-order'}</span></div>
      <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>{o.items.map((i: any) => <div key={i.id} className="p-2 flex justify-between gap-2">{mode === 'split' && <input type="checkbox" checked={pick.includes(i.id)} onChange={(e) => setPick(e.target.checked ? [...pick, i.id] : pick.filter((x) => x !== i.id))} />}<div className="flex-1"><b>{i.quantity}× {i.nameSnapshot}</b><div className="text-xs muted">{i.modifiers.map((m: any) => m.name).join(', ')}{i.notes && ` · “${i.notes}”`}</div></div><b>{money(i.lineTotal)}</b>{['OPEN', 'HELD'].includes(o.status) && !o.tickets?.some((t: any) => t.items.some((x: any) => x.orderItemId === i.id)) && <button className="text-red-600 text-xs" onClick={() => run(() => api(`/api/orders/${o.id}/items/${i.id}`, { method: 'DELETE' }), 'Item removed')}>remove</button>}</div>)}</div>
      <div className="text-right space-y-0.5"><div className="muted">Subtotal {money(o.subtotal)} · Discount −{money(o.discountTotal)} · Tax {money(o.taxTotal)}</div><div className="text-xl font-extrabold">{money(o.total)}</div>{refunded > 0 && <div className="text-red-600">Refunded {money(refunded)}</div>}</div>
      {!!o.payments?.length && <div className="card p-2">{o.payments.map((p: any) => <div key={p.id} className="flex justify-between items-center py-1"><span>{p.method} {p.reference && `· ${p.reference}`} <Badge tone={p.status === 'VERIFIED' ? 'good' : p.status === 'PENDING' ? 'warn' : 'bad'}>{p.status}</Badge></span><span className="flex items-center gap-2">{money(p.amount)}{p.status === 'PENDING' && can(me, 'payment.verify') && <><button className="btn btn-green !min-h-8" onClick={() => run(() => api(`/api/payments/${p.id}/verify`, { body: { ok: true } }), 'Payment verified')}>Mark verified</button><button className="btn btn-danger !min-h-8" onClick={() => run(() => api(`/api/payments/${p.id}/verify`, { body: { ok: false } }), 'Payment rejected')}>Reject</button></>}</span></div>)}{pendingPay?.length > 0 && !can(me, 'payment.verify') && <div className="text-xs muted">A manager must verify pending transfers.</div>}</div>}
      <div className="flex gap-2 flex-wrap">
        <a className="btn" href={`/receipt/${o.id}`} target="_blank" rel="noreferrer"><Printer size={14} />Receipt</a>
        {o.approval === 'PENDING' && <><button className="btn btn-green" onClick={() => run(() => api(`/api/orders/${o.id}/approve`, { body: { approve: true } }), 'Approved & sent to kitchen')}>Approve QR order</button><button className="btn btn-danger" onClick={() => run(() => api(`/api/orders/${o.id}/approve`, { body: { approve: false } }), 'Rejected')}>Reject</button></>}
        {['OPEN', 'HELD'].includes(o.status) && o.approval !== 'PENDING' && <button className="btn btn-primary" onClick={() => setMode(mode === 'pay' ? '' : 'pay')}>Take payment</button>}
        {['OPEN', 'HELD'].includes(o.status) && <button className="btn text-red-600" onClick={() => { const reason = prompt('Reason for cancelling?'); if (reason) withPin((managerPin) => api(`/api/orders/${o.id}/cancel`, { body: { reason, managerPin } })).then(() => { toast('Cancelled'); reload(); }).catch(toastError); }}>Cancel order</button>}
        {o.status === 'OPEN' && o.tableId && <><button className="btn" onClick={() => setMode('move')}>Move table</button><button className="btn" onClick={() => setMode('merge')}>Merge</button><button className="btn" onClick={() => setMode(mode === 'split' ? '' : 'split')}>Split bill</button></>}
        {['PAID', 'REFUNDED'].includes(o.status) && can(me, 'refund.process') && <button className="btn text-red-600" onClick={() => setRefund(true)}>Refund</button>}
      </div>
      {mode === 'move' && <div className="flex gap-2"><select className="input" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Move to table…</option>{tables.data?.filter((t) => t.status !== 'OCCUPIED').map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select><button className="btn btn-primary" disabled={!target} onClick={() => run(() => api(`/api/orders/${o.id}/move`, { body: { tableId: target } }), 'Moved')}>Move</button></div>}
      {mode === 'merge' && <div className="flex gap-2"><select className="input" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Merge in order…</option>{others.data?.filter((x) => x.id !== o.id).map((x) => <option key={x.id} value={x.id}>{x.number} · {money(x.total)}</option>)}</select><button className="btn btn-primary" disabled={!target} onClick={() => run(() => api(`/api/orders/${o.id}/merge`, { body: { sourceOrderId: target } }), 'Merged')}>Merge</button></div>}
      {mode === 'split' && <button className="btn btn-primary" disabled={!pick.length} onClick={() => run(async () => { await api(`/api/orders/${o.id}/split`, { body: { itemIds: pick } }); setPick([]); setMode(''); }, 'Bill split: pay the new order separately from the Open list')}>Split selected into new bill</button>}
      {mode === 'pay' && <PayInline o={o} onDone={() => { setMode(''); reload(); }} />}
    </div>
    <Modal open={refund} onClose={() => setRefund(false)} title="Refund"><RefundForm max={Number(o.total) - refunded} onSubmit={(b) => withPin((managerPin) => api(`/api/orders/${o.id}/refund`, { body: { ...b, managerPin } })).then(() => { setRefund(false); toast('Refund recorded'); reload(); }).catch(toastError)} /></Modal>
    <PinPrompt open={!!pin} onClose={() => setPin(null)} onSubmit={(p) => pin?.(p)} reason="A manager or owner must authorize this." />
  </Modal>;
}
function PayInline({ o, onDone }: { o: any; onDone: () => void }) {
  const paidSoFar = o.payments.filter((p: any) => p.status !== 'FAILED').reduce((s: number, p: any) => s + Number(p.amount), 0); const due = Math.round((Number(o.total) - paidSoFar) * 100) / 100;
  const [m, setM] = useState('CASH'); const [t, setT] = useState(''); const [ref, setRef] = useState('');
  return <div className="card p-3 grid grid-cols-2 gap-2"><Field label="Method"><select className="input" value={m} onChange={(e) => setM(e.target.value)}>{['CASH', 'CARD', 'KHQR', 'QR', 'BANK_TRANSFER', 'STORE_CREDIT'].map((x) => <option key={x}>{x}</option>)}</select></Field>{m === 'CASH' ? <Field label="Tendered"><input className="input" value={t} onChange={(e) => setT(e.target.value)} placeholder={String(due)} /></Field> : m !== 'STORE_CREDIT' ? <Field label="Reference"><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} /></Field> : <div />}
    <button className="btn btn-green col-span-2" onClick={async () => { try { await api(`/api/orders/${o.id}/pay`, { body: { payments: [{ method: m, amount: due, tendered: m === 'CASH' ? parseFloat(t) || due : undefined, reference: ref || undefined }] } }); onDone(); } catch (e) { toastError(e); } }}>Pay {money(due)}</button></div>;
}
function RefundForm({ max, onSubmit }: { max: number; onSubmit: (b: any) => void }) {
  const [a, setA] = useState(max.toFixed(2)); const [m, setM] = useState('CASH'); const [r, setR] = useState(''); const [rs, setRs] = useState(true);
  return <div className="space-y-3"><Field label={`Amount (max ${money(max)})`}><input className="input" value={a} onChange={(e) => setA(e.target.value)} /></Field><Field label="Refund to"><select className="input" value={m} onChange={(e) => setM(e.target.value)}>{['CASH', 'CARD', 'BANK_TRANSFER', 'KHQR', 'QR', 'STORE_CREDIT'].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Reason (required)"><input className="input" value={r} onChange={(e) => setR(e.target.value)} /></Field><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rs} onChange={(e) => setRs(e.target.checked)} />Return ingredients to stock (full refunds only)</label><button className="btn btn-danger w-full" disabled={r.length < 3} onClick={() => onSubmit({ amount: parseFloat(a), method: m, reason: r, restock: rs })}>Issue refund</button></div>;
}
