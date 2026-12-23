'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Trash2, Search, Pause, Play, User, Percent, Printer, X, Coffee, Wifi } from 'lucide-react';
import clsx from 'clsx';
import { api, ApiError, money, newId, toastError, useFetch, useT } from '@/lib/client';
import { can, useUI } from '@/lib/store';
import { Badge, Field, Modal, PinPrompt, Spinner } from '@/components/ui';
import { priceLine, priceOrder, validateSelection, ValidationError, GroupDef } from '@/lib/domain/pricing';
import { enqueue, flushQueue, loadMenu, saveMenu } from '@/lib/offline';

interface Mod { id: string; name: string; priceDelta: number; isDefault: boolean }
interface Group { id: string; name: string; required: boolean; minSelect: number; maxSelect: number; modifiers: Mod[] }
interface Product { id: string; categoryId: string; name: string; nameKm?: string; sku: string; barcode?: string; imageUrl?: string; price: number; happyHour: boolean; featured: boolean; variants: { id: string; name: string; priceDelta: number }[]; groups: Group[] }
interface Menu { categories: { id: string; name: string; nameKm?: string }[]; products: Product[] }
interface Line { key: string; p: Product; variantId: string | null; mods: (Mod & { groupId: string })[]; qty: number; notes: string; discountType: 'PERCENT' | 'FIXED' | null; discountValue: number | null }
type Method = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'QR' | 'KHQR' | 'STORE_CREDIT';

const unit = (l: Line) => { const v = l.p.variants.find((x) => x.id === l.variantId); return priceLine({ basePrice: l.p.price, variantDelta: v?.priceDelta ?? 0, quantity: 1, selected: l.mods.map((m) => ({ id: m.id, groupId: m.groupId, name: m.name, priceDelta: m.priceDelta })) }).unitCents / 100; };
const priced = (l: Line) => { const v = l.p.variants.find((x) => x.id === l.variantId); return priceLine({ basePrice: l.p.price, variantDelta: v?.priceDelta ?? 0, quantity: l.qty, selected: l.mods.map((m) => ({ id: m.id, groupId: m.groupId, name: m.name, priceDelta: m.priceDelta })), discountType: l.discountType, discountValue: l.discountValue }); };

export default function POS() {
  const t = useT(); const { me, branchId, lang, toast } = useUI(); const st = me?.business?.settings; const cur = st?.currency ?? 'USD'; const rate = Number(st?.khrRate ?? 4100);
  const [menu, setMenu] = useState<Menu | null>(null); const [cat, setCat] = useState('all'); const [q, setQ] = useState(''); const [lines, setLines] = useState<Line[]>([]);
  const [custom, setCustom] = useState<Product | null>(null); const [type, setType] = useState<'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'>('TAKEAWAY'); const [tableId, setTableId] = useState('');
  const [customer, setCustomer] = useState<{ id: string; name: string; points: number; storeCredit: string } | null>(null); const [custOpen, setCustOpen] = useState(false); const [notes, setNotes] = useState('');
  const [disc, setDisc] = useState<{ type: 'PERCENT' | 'FIXED'; value: number } | null>(null); const [discOpen, setDiscOpen] = useState(false); const [pts, setPts] = useState(0);
  const [pay, setPay] = useState(false); const [heldOpen, setHeldOpen] = useState(false); const [receipt, setReceipt] = useState<{ id?: string; number: string; offline?: boolean } | null>(null);
  const [pin, setPin] = useState<null | ((pin: string) => void)>(null); const [online, setOnline] = useState(true); const [openReg, setOpenReg] = useState(false);
  const reqId = useRef(newId()); const busy = useRef(false); const search = useRef<HTMLInputElement>(null);
  const tables = useFetch<{ id: string; label: string; status: string; orders: { id: string }[] }[]>(branchId ? '/api/tables' : null);
  const reg = useFetch<{ session: { id: string; openingBalance: number } | null }>('/api/cash/session');
  const held = useFetch<any[]>(heldOpen ? '/api/orders?status=HELD' : null);

  useEffect(() => { // menu with offline cache fallback
    if (!branchId) return;
    api<Menu>('/api/menu').then((m) => { setMenu(m); saveMenu(branchId, m); }).catch(async () => { const c = await loadMenu(branchId); if (c) { setMenu(c.data as Menu); toast('Offline: using cached menu', 'err'); } });
  }, [branchId, toast]);
  useEffect(() => {
    setOnline(navigator.onLine); const sync = () => flushQueue((body) => api('/api/sync', { body })).then((r) => r.synced && toast(`${r.synced} offline sale(s) synced`));
    const on = () => { setOnline(true); sync(); }; const off = () => setOnline(false); addEventListener('online', on); addEventListener('offline', off); const i = setInterval(() => navigator.onLine && sync(), 20000); sync();
    return () => { removeEventListener('online', on); removeEventListener('offline', off); clearInterval(i); };
  }, [toast]);

  const totals = useMemo(() => {
    const pl = lines.map(priced); const ptsCents = Math.round(pts * 0.01 * 100); // preview only; server uses configured point value
    return priceOrder({ lines: pl, discountType: disc?.type, discountValue: disc?.value, taxRatePercent: Number(st?.taxRate ?? 0), taxInclusive: !!st?.taxInclusive, pointsDiscountCents: ptsCents });
  }, [lines, disc, pts, st]);
  const reset = () => { setLines([]); setDisc(null); setCustomer(null); setNotes(''); setPts(0); setTableId(''); reqId.current = newId(); };
  const products = useMemo(() => (menu?.products ?? []).filter((p) => (cat === 'all' || (cat === 'featured' ? p.featured : p.categoryId === cat)) && (!q || `${p.name} ${p.sku} ${p.nameKm ?? ''}`.toLowerCase().includes(q.toLowerCase()))), [menu, cat, q]);

  const addLine = useCallback((p: Product, variantId: string | null, mods: Line['mods'], qty = 1, n = '') => setLines((ls) => {
    const sig = `${p.id}|${variantId}|${mods.map((m) => m.id).sort().join(',')}|${n}`; const i = ls.findIndex((l) => l.key === sig && !l.discountType);
    if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: Math.min(99, l.qty + qty) } : l));
    return [...ls, { key: sig, p, variantId, mods, qty, notes: n, discountType: null, discountValue: null }];
  }), []);
  const quickAdd = (p: Product) => { // simple products (no required choices) add instantly; everything else opens the customizer
    if (p.groups.some((g) => g.required) || p.variants.length) setCustom(p); else addLine(p, null, []);
  };
  useEffect(() => { // keyboard shortcuts: F2 search, F4 pay, F8 hold, Esc clear search
    const h = (e: KeyboardEvent) => { if (e.key === 'F2') { e.preventDefault(); search.current?.focus(); } if (e.key === 'F4') { e.preventDefault(); if (lines.length) setPay(true); } if (e.key === 'F8') { e.preventDefault(); hold(); } };
    addEventListener('keydown', h); return () => removeEventListener('keydown', h);
  });
  const onScan = (e: React.KeyboardEvent<HTMLInputElement>) => { // barcode scanners "type" the code then press Enter
    if (e.key !== 'Enter' || !menu) return; const v = q.trim().toLowerCase(); const hit = menu.products.find((p) => p.barcode === q.trim() || p.sku.toLowerCase() === v);
    if (hit) { quickAdd(hit); setQ(''); } else if (products.length === 1) { quickAdd(products[0]); setQ(''); }
  };

  const orderBody = (hold = false) => ({ type, tableId: type === 'DINE_IN' && tableId ? tableId : null, customerId: customer?.id ?? null, notes: notes || undefined, hold, clientRequestId: reqId.current, pointsToRedeem: pts || undefined,
    discountType: disc?.type, discountValue: disc?.value, items: lines.map((l) => ({ productId: l.p.id, variantId: l.variantId, quantity: l.qty, modifierIds: l.mods.map((m) => m.id), notes: l.notes || undefined, discountType: l.discountType, discountValue: l.discountValue })) });
  /** Runs a request; if the server demands a manager override, prompts for the PIN and retries once. */
  async function withPin<T>(fn: (pin?: string) => Promise<T>): Promise<T> {
    try { return await fn(); } catch (e) {
      if (e instanceof ApiError && e.status === 403 && /manager/i.test(e.message)) return new Promise<T>((res, rej) => setPin(() => (p: string) => { setPin(null); fn(p).then(res, rej); }));
      throw e;
    }
  }
  async function hold() {
    if (!lines.length || busy.current) return; busy.current = true;
    try { await withPin((managerPin) => api('/api/orders', { body: { ...orderBody(true), managerPin } })); toast('Order held'); reset(); } catch (e) { toastError(e); } finally { busy.current = false; }
  }
  async function resume(id: string) {
    try { const o = await api<any>(`/api/orders/${id}`); await api(`/api/orders/${id}/resume`, { body: {} }); toast(`Resumed ${o.number}`); setHeldOpen(false); setPay(false); window.location.href = `/orders?focus=${id}`; } catch (e) { toastError(e); }
  }
  async function submitKitchen() { // dine-in: send to kitchen now, pay later
    if (!lines.length || busy.current) return; busy.current = true;
    try { const r = await withPin((managerPin) => api<{ number: string }>('/api/orders', { body: { ...orderBody(), managerPin } })); toast(`Sent to kitchen · ${r.number}`); reset(); tables.reload(); } catch (e) { toastError(e); } finally { busy.current = false; }
  }
  async function checkout(payments: { method: Method; amount: number; tendered?: number; reference?: string }[]) {
    if (busy.current) return; busy.current = true;
    try {
      if (!navigator.onLine) { // offline: queue with idempotency key; NOT confirmed until the server acknowledges
        if (payments.some((p) => !['CASH', 'CARD'].includes(p.method))) throw new Error('Only cash and card can be recorded while offline');
        const body = orderBody(); await enqueue({ clientRequestId: reqId.current, createdAt: new Date().toISOString(), order: body as never, payments, total: totals.total / 100 });
        setReceipt({ number: 'PENDING SYNC', offline: true }); setPay(false); reset(); return;
      }
      const r = await withPin((managerPin) => api<{ id: string; number: string }>('/api/orders', { body: { ...orderBody(), managerPin } }));
      const p = await api<{ paid?: boolean; alreadyPaid?: boolean }>(`/api/orders/${r.id}/pay`, { body: { payments } });
      setReceipt({ id: r.id, number: r.number }); setPay(false); if (!p.paid && !p.alreadyPaid) toast('Payment recorded. Awaiting manual verification', 'ok'); reset(); tables.reload(); reg.reload();
    } catch (e) { toastError(e); } finally { busy.current = false; }
  }

  if (!menu) return <Spinner />;
  const needRegister = can(me, 'cash.manage') && reg.data && !reg.data.session;
  return (
    <div className="h-[calc(100vh-57px)] md:h-[calc(100vh-57px)] flex flex-col lg:flex-row overflow-hidden">
      {/* categories */}
      <div className="lg:w-40 shrink-0 flex lg:flex-col gap-1 p-2 overflow-auto border-b lg:border-b-0 lg:border-r" style={{ borderColor: 'var(--line)' }}>
        {[{ id: 'all', name: t('all') }, { id: 'featured', name: '★ Featured' }, ...menu.categories.map((c) => ({ id: c.id, name: lang === 'km' && c.nameKm ? c.nameKm : c.name }))].map((c) => <button key={c.id} onClick={() => setCat(c.id)} className={clsx('btn !justify-start whitespace-nowrap lg:w-full', cat === c.id ? 'btn-primary' : 'btn-ghost')}>{c.name}</button>)}
      </div>
      {/* products */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="p-2 flex gap-2">
          <div className="relative flex-1"><Search size={16} className="absolute left-3 top-3 muted" /><input ref={search} className="input !pl-9" placeholder={`${t('search')} (F2) · scan barcode`} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onScan} /></div>
          <button className="btn" onClick={() => setHeldOpen(true)}><Pause size={16} />{t('held')}</button>
          {!online && <Badge tone="bad">Offline</Badge>}
        </div>
        {needRegister && <div className="mx-2 mb-2 card p-3 flex items-center justify-between text-sm"><span>Open the register to accept cash payments.</span><button className="btn btn-green" onClick={() => setOpenReg(true)}>{t('open_register')}</button></div>}
        <div className="flex-1 overflow-auto p-2 grid gap-2 content-start grid-cols-[repeat(auto-fill,minmax(130px,1fr))]">
          {products.map((p) => <button key={p.id} onClick={() => quickAdd(p)} className="card p-2 text-left hover:shadow-md active:scale-[.97] transition">
            <div className="aspect-[4/3] rounded-xl mb-2 grid place-items-center overflow-hidden" style={{ background: 'color-mix(in srgb, var(--accent) 10%, var(--card))' }}>{p.imageUrl ? <img src={p.imageUrl} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Coffee className="muted" />}</div>
            <div className="font-bold text-sm leading-tight line-clamp-2">{lang === 'km' && p.nameKm ? p.nameKm : p.name}</div>
            <div className="flex items-center justify-between mt-1"><span className="font-extrabold">{money(p.price, cur, rate)}</span>{p.happyHour && <Badge tone="good">Happy hr</Badge>}</div>
          </button>)}
          {!products.length && <div className="col-span-full muted text-center py-10">No products found</div>}
        </div>
      </div>
      {/* cart */}
      <div className="lg:w-[380px] shrink-0 flex flex-col border-t lg:border-t-0 lg:border-l max-h-[55vh] lg:max-h-none" style={{ borderColor: 'var(--line)', background: 'var(--card)' }}>
        <div className="p-3 flex gap-2 items-center border-b" style={{ borderColor: 'var(--line)' }}>
          <div className="flex rounded-xl overflow-hidden border" style={{ borderColor: 'var(--line)' }}>{(['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const).map((k) => <button key={k} onClick={() => setType(k)} className={clsx('px-3 py-2 text-xs font-bold', type === k ? 'btn-primary' : '')}>{t(k.toLowerCase())}</button>)}</div>
          {type === 'DINE_IN' && <select className="input !w-auto !py-1" value={tableId} onChange={(e) => setTableId(e.target.value)} aria-label="Table"><option value="">Table…</option>{tables.data?.map((x) => <option key={x.id} value={x.id}>{x.label}{x.orders.length ? ' •' : ''}</option>)}</select>}
        </div>
        <div className="flex-1 overflow-auto">
          {!lines.length && <div className="muted text-sm text-center py-10">{t('empty_cart')}</div>}
          {lines.map((l) => <div key={l.key} className="p-3 border-b flex gap-2" style={{ borderColor: 'var(--line)' }}>
            <div className="flex-1 min-w-0"><div className="font-bold text-sm">{l.p.name}{l.variantId && ` · ${l.p.variants.find((v) => v.id === l.variantId)?.name}`}</div>
              {!!l.mods.length && <div className="text-xs muted">{l.mods.map((m) => m.name).join(', ')}</div>}{l.notes && <div className="text-xs italic muted">“{l.notes}”</div>}
              {l.discountType && <div className="text-xs text-[color:var(--leaf)]">−{l.discountType === 'PERCENT' ? `${l.discountValue}%` : money(l.discountValue)}</div>}
              <div className="flex items-center gap-1 mt-1"><button className="btn !p-1 !min-h-8 !w-8" onClick={() => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: Math.max(1, x.qty - 1) } : x)))} aria-label="Less"><Minus size={14} /></button><span className="w-8 text-center font-bold">{l.qty}</span><button className="btn !p-1 !min-h-8 !w-8" onClick={() => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: Math.min(99, x.qty + 1) } : x)))} aria-label="More"><Plus size={14} /></button>
                <button className="btn btn-ghost !p-1 !min-h-8" onClick={() => { const v = prompt('Item discount: enter % (e.g. 10%) or amount (e.g. 1.5). Empty to clear', ''); if (v === null) return; if (!v.trim()) return setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, discountType: null, discountValue: null } : x))); const pct = v.includes('%'); const n = parseFloat(v); if (!(n > 0)) return; setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, discountType: pct ? 'PERCENT' : 'FIXED', discountValue: n } : x))); }} aria-label="Item discount"><Percent size={14} /></button></div></div>
            <div className="text-right"><div className="font-extrabold">{money(priced(l).totalCents / 100, cur, rate)}</div><button className="btn btn-ghost !p-1 !min-h-8 text-red-600" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove"><Trash2 size={15} /></button></div>
          </div>)}
        </div>
        <div className="p-3 border-t space-y-2" style={{ borderColor: 'var(--line)' }}>
          <div className="flex gap-2"><button className="btn flex-1 !justify-start" onClick={() => setCustOpen(true)}><User size={15} />{customer ? `${customer.name} · ${customer.points} pts` : t('customer')}</button>{customer && <button className="btn btn-ghost !p-2" onClick={() => { setCustomer(null); setPts(0); }}><X size={15} /></button>}<button className="btn" onClick={() => setDiscOpen(true)}><Percent size={15} />{disc ? (disc.type === 'PERCENT' ? `${disc.value}%` : money(disc.value)) : t('discount')}</button></div>
          <input className="input" placeholder={t('notes')} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
          <div className="text-sm space-y-0.5"><Row k={t('subtotal')} v={money(totals.subtotal / 100, cur, rate)} />{totals.discount > 0 && <Row k={t('discount')} v={`−${money(totals.discount / 100, cur, rate)}`} />}<Row k={`${t('tax')} ${st?.taxRate ?? 0}%`} v={money(totals.tax / 100, cur, rate)} />
            <div className="flex justify-between text-xl font-extrabold pt-1"><span>{t('total')}</span><span>{money(totals.total / 100, cur, rate)}</span></div>{cur === 'USD' && <div className="text-xs muted text-right">≈ {money(totals.total / 100, 'KHR', rate)}</div>}</div>
          <div className="flex gap-2"><button className="btn" disabled={!lines.length} onClick={hold} title="F8"><Pause size={16} />{t('hold')}</button>{type === 'DINE_IN' && tableId && <button className="btn btn-green" disabled={!lines.length} onClick={submitKitchen}>Send</button>}<button className="btn btn-primary flex-1 !min-h-12 text-base" disabled={!lines.length} onClick={() => setPay(true)} title="F4">{t('pay')} {money(totals.total / 100, cur, rate)}</button></div>
        </div>
      </div>
      {custom && <Customize p={custom} cur={cur} rate={rate} onClose={() => setCustom(null)} onAdd={(v, mods, qty, n) => { addLine(custom, v, mods, qty, n); setCustom(null); }} />}
      {pay && <Checkout total={totals.total} cur={cur} rate={rate} customer={customer} online={online} onClose={() => setPay(false)} onPay={checkout} />}
      <CustomerPicker open={custOpen} onClose={() => setCustOpen(false)} onPick={(c) => { setCustomer(c); setCustOpen(false); }} />
      <Modal open={discOpen} onClose={() => setDiscOpen(false)} title="Order discount"><DiscForm cur={disc} onApply={(d) => { setDisc(d); setDiscOpen(false); }} pointsMax={customer?.points ?? 0} pts={pts} setPts={setPts} /></Modal>
      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title={t('held')}>{held.loading ? <Spinner /> : held.data?.length ? held.data.map((o) => <div key={o.id} className="flex items-center justify-between py-2 border-b" style={{ borderColor: 'var(--line)' }}><div><div className="font-bold">{o.number}</div><div className="text-xs muted">{o.items.length} items · {money(o.total, cur, rate)} · {new Date(o.createdAt).toLocaleTimeString()}</div></div><div className="flex gap-2"><button className="btn btn-primary" onClick={() => resume(o.id)}><Play size={14} />Resume</button><button className="btn btn-ghost text-red-600" onClick={async () => { try { await api(`/api/orders/${o.id}/cancel`, { body: { reason: 'Held order discarded' } }); held.reload(); } catch (e) { toastError(e); } }}><Trash2 size={14} /></button></div></div>) : <div className="muted text-center py-6">No held orders</div>}</Modal>
      <Modal open={openReg} onClose={() => setOpenReg(false)} title={t('open_register')}><OpenRegister onDone={() => { setOpenReg(false); reg.reload(); }} /></Modal>
      <Modal open={!!receipt} onClose={() => setReceipt(null)} title={receipt?.offline ? 'Saved offline' : 'Order complete'}>
        {receipt?.offline ? <p className="text-sm">This sale is stored securely on this device and is <b>not yet confirmed</b> by the server. It will sync automatically when the connection returns.</p> : <p className="text-sm mb-3">Order <b>{receipt?.number}</b> recorded.</p>}
        {receipt?.id && <div className="flex gap-2 flex-wrap"><a className="btn btn-primary" href={`/receipt/${receipt.id}`} target="_blank" rel="noreferrer"><Printer size={16} />{t('print')} {t('receipt')}</a><button className="btn" onClick={async () => { const r = await api<{ url: string }>(`/api/orders/${receipt.id}/receipt`, { method: 'POST', body: {} }); await navigator.clipboard?.writeText(r.url).catch(() => {}); toast('Digital receipt link copied'); }}>Copy digital receipt link</button></div>}
      </Modal>
      <PinPrompt open={!!pin} onClose={() => setPin(null)} onSubmit={(p) => pin?.(p)} reason="This action needs a manager or owner PIN." />
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between muted"><span>{k}</span><span>{v}</span></div>;

function Customize({ p, cur, rate, onClose, onAdd }: { p: Product; cur: string; rate: number; onClose: () => void; onAdd: (variantId: string | null, mods: Line['mods'], qty: number, notes: string) => void }) {
  const [v, setV] = useState<string | null>(p.variants[0]?.id ?? null); const [qty, setQty] = useState(1); const [notes, setNotes] = useState(''); const [err, setErr] = useState('');
  const [sel, setSel] = useState<Record<string, string[]>>(() => Object.fromEntries(p.groups.map((g) => [g.id, g.modifiers.filter((m) => m.isDefault).slice(0, g.maxSelect).map((m) => m.id)])));
  const toggle = (g: Group, m: Mod) => setSel((s) => { const cur = s[g.id] ?? []; if (cur.includes(m.id)) return { ...s, [g.id]: g.required && g.minSelect <= 1 && cur.length === 1 ? cur : cur.filter((x) => x !== m.id) }; return { ...s, [g.id]: g.maxSelect === 1 ? [m.id] : cur.length >= g.maxSelect ? cur : [...cur, m.id] }; });
  const mods = p.groups.flatMap((g) => g.modifiers.filter((m) => sel[g.id]?.includes(m.id)).map((m) => ({ ...m, groupId: g.id })));
  const line: Line = { key: '', p, variantId: v, mods, qty, notes, discountType: null, discountValue: null };
  function add() { try { validateSelection(p.groups.map((g): GroupDef => ({ ...g, modifiers: g.modifiers.map((m) => ({ ...m, groupId: g.id })) })), mods.map((m) => m.id)); onAdd(v, mods, qty, notes.trim()); } catch (e) { setErr(e instanceof ValidationError ? e.message : 'Invalid selection'); } }
  return <Modal open onClose={onClose} title={p.name} wide>
    <div className="space-y-4">
      {!!p.variants.length && <div><div className="label">Size</div><div className="flex gap-2 flex-wrap">{p.variants.map((x) => <button key={x.id} onClick={() => setV(x.id)} className={clsx('btn', v === x.id && 'btn-primary')}>{x.name}{x.priceDelta ? ` +${money(x.priceDelta, cur, rate)}` : ''}</button>)}</div></div>}
      {p.groups.map((g) => <div key={g.id}><div className="label">{g.name} {g.required && <Badge tone="warn">Required</Badge>} {g.maxSelect > 1 && <span className="muted">· up to {g.maxSelect}</span>}</div><div className="flex gap-2 flex-wrap">{g.modifiers.map((m) => <button key={m.id} onClick={() => toggle(g, m)} className={clsx('btn', sel[g.id]?.includes(m.id) && 'btn-primary')}>{m.name}{m.priceDelta ? ` +${money(m.priceDelta, cur, rate)}` : ''}</button>)}</div></div>)}
      <Field label="Special instructions (sent to barista)"><input className="input" maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. extra hot, no straw" /></Field>
      {err && <div className="text-sm text-red-600" role="alert">{err}</div>}
      <div className="flex items-center gap-3"><div className="flex items-center gap-2"><button className="btn !p-2" onClick={() => setQty(Math.max(1, qty - 1))}><Minus size={16} /></button><b className="w-8 text-center">{qty}</b><button className="btn !p-2" onClick={() => setQty(Math.min(99, qty + 1))}><Plus size={16} /></button></div>
        <button className="btn btn-primary flex-1 !min-h-12" onClick={add}>Add · {money(unit(line) * qty, cur, rate)}</button></div>
    </div></Modal>;
}

function Checkout({ total, cur, rate, customer, online, onClose, onPay }: { total: number; cur: string; rate: number; customer: { storeCredit: string } | null; online: boolean; onClose: () => void; onPay: (p: { method: Method; amount: number; tendered?: number; reference?: string }[]) => void }) {
  const t = useT(); const due0 = total / 100; const [rows, setRows] = useState<{ method: Method; amount: string; tendered: string; reference: string }[]>([{ method: 'CASH', amount: due0.toFixed(2), tendered: '', reference: '' }]);
  const paid = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0); const remaining = Math.round((due0 - paid) * 100) / 100; const set = (i: number, k: string, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const methods: [Method, string][] = [['CASH', t('cash')], ['CARD', t('card')], ['KHQR', 'KHQR'], ['QR', 'QR'], ['BANK_TRANSFER', t('bank')], ['STORE_CREDIT', t('store_credit')]];
  const valid = Math.abs(remaining) < 0.005 && rows.every((r) => (parseFloat(r.amount) || 0) > 0 && (r.method === 'CASH' || r.method === 'STORE_CREDIT' || (r.method === 'CARD' && !online) || r.reference.trim()));
  const change = rows.filter((r) => r.method === 'CASH').reduce((s, r) => s + Math.max(0, (parseFloat(r.tendered) || parseFloat(r.amount) || 0) - (parseFloat(r.amount) || 0)), 0);
  return <Modal open onClose={onClose} title={`${t('pay')} · ${money(due0, cur, rate)}`} wide>
    <div className="space-y-3">
      {rows.map((r, i) => <div key={i} className="card p-3 space-y-2">
        <div className="flex gap-1 flex-wrap">{methods.map(([m, l]) => <button key={m} onClick={() => set(i, 'method', m)} className={clsx('btn !min-h-9 !py-1', r.method === m && 'btn-primary')} disabled={m === 'STORE_CREDIT' && !customer}>{l}</button>)}{rows.length > 1 && <button className="btn btn-ghost text-red-600 ml-auto" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={14} /></button>}</div>
        <div className="grid grid-cols-2 gap-2"><Field label="Amount"><input className="input" inputMode="decimal" value={r.amount} onChange={(e) => set(i, 'amount', e.target.value)} /></Field>
          {r.method === 'CASH' ? <Field label={t('tendered')}><input className="input" inputMode="decimal" value={r.tendered} onChange={(e) => set(i, 'tendered', e.target.value)} placeholder={r.amount} /></Field> : r.method === 'STORE_CREDIT' ? <div className="text-sm muted self-end pb-2">Balance {money(customer?.storeCredit, cur, rate)}</div> : <Field label="Reference no."><input className="input" value={r.reference} onChange={(e) => set(i, 'reference', e.target.value)} placeholder={r.method === 'CARD' ? 'Last 4 / approval code' : 'Transaction ID'} /></Field>}</div>
        {r.method === 'CASH' && <div className="flex gap-1 flex-wrap">{[1, 5, 10, 20, 50, 100].map((n) => <button key={n} className="btn !min-h-8 !py-0.5 text-xs" onClick={() => set(i, 'tendered', String(n))}>${n}</button>)}<button className="btn !min-h-8 !py-0.5 text-xs" onClick={() => set(i, 'tendered', r.amount)}>Exact</button></div>}
        {['KHQR', 'QR', 'BANK_TRANSFER'].includes(r.method) && <div className="text-xs muted">Recorded as <b>pending</b>. A manager must verify the transfer in the bank/KHQR app before the sale is finalized. Nothing is auto-verified.</div>}
      </div>)}
      <div className="flex items-center justify-between"><button className="btn" onClick={() => setRows([...rows, { method: 'CARD', amount: Math.max(0, remaining).toFixed(2), tendered: '', reference: '' }])}>+ Split payment</button>
        <div className="text-right"><div className={clsx('font-bold', Math.abs(remaining) < 0.005 ? 'text-[color:var(--leaf)]' : 'text-red-600')}>{remaining > 0.004 ? `Remaining ${money(remaining, cur, rate)}` : remaining < -0.004 ? `Over by ${money(-remaining, cur, rate)}` : 'Fully allocated'}</div>{change > 0 && <div className="text-lg font-extrabold">{t('change')}: {money(change, cur, rate)}</div>}</div></div>
      <button className="btn btn-green w-full !min-h-12 text-base" disabled={!valid} onClick={() => onPay(rows.map((r) => ({ method: r.method, amount: parseFloat(r.amount), tendered: r.method === 'CASH' ? parseFloat(r.tendered) || parseFloat(r.amount) : undefined, reference: r.reference || undefined })))}>{online ? 'Complete payment' : 'Save offline'}</button>
    </div></Modal>;
}

function CustomerPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (c: any) => void }) {
  const [q, setQ] = useState(''); const [adding, setAdding] = useState(false); const [f, setF] = useState({ name: '', phone: '' }); const list = useFetch<any[]>(open ? `/api/customers?q=${encodeURIComponent(q)}` : null);
  return <Modal open={open} onClose={onClose} title="Customer (optional, guest checkout is fine)">
    <input className="input mb-3" autoFocus placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="max-h-64 overflow-auto">{list.data?.map((c) => <button key={c.id} className="w-full text-left p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 flex justify-between" onClick={() => onPick(c)}><span><b>{c.name}</b> <span className="muted text-xs">{c.phone}</span></span><Badge>{c.tier} · {c.points} pts</Badge></button>)}</div>
    {adding ? <div className="grid grid-cols-2 gap-2 mt-3"><input className="input" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input className="input" placeholder="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /><button className="btn btn-primary col-span-2" onClick={async () => { try { onPick(await api('/api/customers', { body: f })); setAdding(false); } catch (e) { toastError(e); } }}>Create & select</button></div> : <button className="btn mt-3 w-full" onClick={() => setAdding(true)}>+ New customer</button>}
  </Modal>;
}
function DiscForm({ cur, onApply, pointsMax, pts, setPts }: { cur: { type: 'PERCENT' | 'FIXED'; value: number } | null; onApply: (d: { type: 'PERCENT' | 'FIXED'; value: number } | null) => void; pointsMax: number; pts: number; setPts: (n: number) => void }) {
  const [type, setType] = useState<'PERCENT' | 'FIXED'>(cur?.type ?? 'PERCENT'); const [v, setV] = useState(String(cur?.value ?? ''));
  return <div className="space-y-3"><div className="flex gap-2"><button className={clsx('btn flex-1', type === 'PERCENT' && 'btn-primary')} onClick={() => setType('PERCENT')}>Percent %</button><button className={clsx('btn flex-1', type === 'FIXED' && 'btn-primary')} onClick={() => setType('FIXED')}>Amount $</button></div>
    <input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder="0" />
    <p className="text-xs muted">Cashiers can give up to 10% (or $5). Larger discounts ask for a manager PIN at checkout.</p>
    {pointsMax > 0 && <Field label={`Redeem loyalty points (balance ${pointsMax})`}><input className="input" type="number" min={0} max={pointsMax} value={pts || ''} onChange={(e) => setPts(Math.min(pointsMax, Math.max(0, parseInt(e.target.value) || 0)))} /></Field>}
    <div className="flex gap-2"><button className="btn flex-1" onClick={() => onApply(null)}>Clear</button><button className="btn btn-primary flex-1" onClick={() => onApply(parseFloat(v) > 0 ? { type, value: parseFloat(v) } : null)}>Apply</button></div></div>;
}
function OpenRegister({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState('50'); return <div className="space-y-3"><Field label="Opening cash in drawer"><input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></Field><button className="btn btn-primary w-full" onClick={async () => { try { await api('/api/cash/session', { body: { openingBalance: parseFloat(v) || 0 } }); onDone(); } catch (e) { toastError(e); } }}>Open register</button></div>;
}
