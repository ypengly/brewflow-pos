'use client';
import { Printer } from 'lucide-react';
import { money } from '@/lib/client';

export default function Receipt({ r }: { r: any }) {
  const d = new Date(r.date);
  return <div className="min-h-screen p-4 flex flex-col items-center" style={{ background: 'var(--bg)' }}>
    <div className="print-area card p-5 w-full max-w-[340px] text-sm font-mono" style={{ background: '#fff', color: '#000' }}>
      <div className="text-center"><div className="font-extrabold text-base">{r.business}</div><div>{r.branch}</div>{r.address && <div>{r.address}</div>}{r.phone && <div>{r.phone}</div>}{r.header && <div className="mt-1">{r.header}</div>}</div>
      <hr className="my-2 border-dashed border-black" />
      <div className="flex justify-between"><span>{r.number}</span><span>{d.toLocaleString()}</span></div>
      <div>{r.type.replace('_', ' ')}{r.table && ` · Table ${r.table}`} · {r.cashier}</div>{r.customer && <div>Customer: {r.customer}</div>}
      {r.status !== 'PAID' && <div className="font-bold text-center my-1">*** {r.status} ***</div>}
      <hr className="my-2 border-dashed border-black" />
      {r.items.map((i: any, k: number) => <div key={k} className="mb-1"><div className="flex justify-between"><span>{i.qty}× {i.name}</span><span>{money(i.total)}</span></div>{!!i.mods.length && <div className="pl-3 text-xs">+ {i.mods.join(', ')}</div>}{i.notes && <div className="pl-3 text-xs">“{i.notes}”</div>}{i.discount > 0 && <div className="pl-3 text-xs">discount −{money(i.discount)}</div>}</div>)}
      <hr className="my-2 border-dashed border-black" />
      <div className="flex justify-between"><span>Subtotal</span><span>{money(r.subtotal)}</span></div>{r.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>−{money(r.discount)}</span></div>}<div className="flex justify-between"><span>Tax</span><span>{money(r.tax)}</span></div>
      <div className="flex justify-between font-extrabold text-base mt-1"><span>TOTAL</span><span>{money(r.total)}</span></div><div className="text-right text-xs">≈ {money(r.total, 'KHR', r.khrRate)}</div>
      <hr className="my-2 border-dashed border-black" />
      {r.payments.map((p: any, k: number) => <div key={k}><div className="flex justify-between"><span>{p.method.replace('_', ' ')}{p.reference && ` (${p.reference})`}</span><span>{money(p.amount)}</span></div>{p.tendered != null && <div className="flex justify-between text-xs"><span>Tendered {money(p.tendered)}</span><span>Change {money(p.change)}</span></div>}</div>)}
      {r.loyaltyPoints != null && <div className="mt-2 text-xs">Loyalty points balance: {r.loyaltyPoints}</div>}
      <div className="text-center mt-3">{r.footer}</div>
    </div>
    <button className="btn btn-primary mt-4 no-print" onClick={() => window.print()}><Printer size={16} />Print receipt</button>
    <p className="text-xs muted mt-2 no-print max-w-xs text-center">Prints at 80 mm width. For thermal printers choose the printer in the browser dialog and disable headers/footers.</p>
  </div>;
}
