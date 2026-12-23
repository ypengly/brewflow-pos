'use client';
import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { money, useFetch } from '@/lib/client';
import { can, useUI } from '@/lib/store';
import { Empty, Spinner, Stat } from './ui';

const COLORS = ['#744a2b', '#25563f', '#c9a883', '#ad7f55', '#5fae8a', '#3d251a', '#8f6038'];
const iso = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
export default function ReportView({ compact }: { compact?: boolean }) {
  const { me, branchId } = useUI(); const [from, setFrom] = useState(iso(new Date())); const [to, setTo] = useState(iso(new Date())); const [all, setAll] = useState(false);
  const qs = `from=${from}&to=${to}${all ? '&all=1' : ''}`; const { data: r, loading } = useFetch<any>(`/api/reports/summary?${qs}`, { poll: compact ? 30000 : undefined });
  const preset = (days: number) => { const d = new Date(); setTo(iso(d)); setFrom(iso(new Date(d.getTime() - (days - 1) * 86400000))); };
  const multi = can(me, 'report.all'); const t = r?.totals;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-2">
      {[['Today', 1], ['7 days', 7], ['30 days', 30], ['90 days', 90]].map(([l, d]) => <button key={l as string} className="btn" onClick={() => preset(d as number)}>{l}</button>)}
      <div><label className="label">From</label><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div><div><label className="label">To</label><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      {multi && <label className="flex items-center gap-2 text-sm font-semibold pb-2"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />All branches</label>}
      <div className="flex-1" />{!compact && ['sales', 'items', 'inventory'].map((k) => <a key={k} className="btn" href={`/api/reports/export?type=${k}&${qs}${branchId ? `&branchId=${branchId}` : ''}`}><Download size={14} />{k} CSV</a>)}
    </div>
    {loading || !t ? <Spinner /> : <>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        <Stat label="Revenue (incl. tax)" value={money(t.revenue)} sub={`${t.orders} orders · avg ${money(t.averageOrderValue)}`} /><Stat label="Net sales" value={money(t.netSales)} sub={`discounts ${money(t.discounts)} · refunds ${money(t.refunds)}`} />
        <Stat label="Gross profit" value={money(t.grossProfit)} sub={`${t.grossMarginPct}% margin · COGS ${money(t.cogs)}`} tone="good" /><Stat label="Net profit" value={money(t.netProfit)} sub={`expenses ${money(t.operatingExpenses)} · waste ${money(t.wasteSpoilage)}`} tone={t.netProfit >= 0 ? 'good' : 'bad'} />
        {!compact && <><Stat label="Items sold" value={t.itemsSold} /><Stat label="Tax collected" value={money(t.tax)} /><Stat label="Inventory purchases" value={money(t.inventoryPurchases)} sub="cash spent on stock" /><Stat label="Average order" value={money(t.averageOrderValue)} /></>}
      </div>
      {!t.orders ? <Empty>No sales in this period yet. Reports are built only from real completed sales.</Empty> : <div className="grid gap-4 lg:grid-cols-2">
        <Chart title="Hourly sales"><BarChart data={r.hourly}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="sales" fill="#744a2b" radius={[4, 4, 0, 0]} /></BarChart></Chart>
        <Chart title="Daily revenue (net of tax)"><AreaChart data={r.daily}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="date" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Area dataKey="revenue" stroke="#25563f" fill="#25563f33" /></AreaChart></Chart>
        <Chart title="Sales by category"><PieChart><Pie data={r.byCategory} dataKey="value" nameKey="name" outerRadius={90} label={(e) => e.name}>{r.byCategory.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></Chart>
        <Chart title="Gross margin trend (%)"><LineChart data={r.daily}><CartesianGrid strokeDasharray="3 3" opacity={0.3} /><XAxis dataKey="date" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Line dataKey="marginPct" stroke="#c9a883" strokeWidth={2} /></LineChart></Chart>
        <List title="Best-selling drinks" rows={r.bestDrinks.map((x: any) => [x.name, `${x.qty} sold · ${money(x.revenue)}`])} /><List title="Best-selling food" rows={r.bestFood.map((x: any) => [x.name, `${x.qty} sold · ${money(x.revenue)}`])} />
        <List title="By payment method" rows={r.byPayment.map((x: any) => [x.name, money(x.value)])} /><List title="By cashier" rows={r.byCashier.map((x: any) => [x.name, money(x.value)])} />{all && <List title="By branch" rows={r.byBranch.map((x: any) => [x.name, money(x.value)])} />}
      </div>}
      {!compact && <p className="text-xs muted">Definitions: revenue = sale totals incl. tax · net sales = revenue − tax − refunds · gross profit = net sales − recipe cost of goods sold · net profit = gross profit − operating expenses − waste/spoilage. Stock purchases are shown separately as cash outflow.</p>}
    </>}
  </div>;
}
const Chart = ({ title, children }: { title: string; children: React.ReactElement }) => <div className="card p-4"><div className="font-bold mb-2 text-sm">{title}</div><div className="h-60"><ResponsiveContainer>{children}</ResponsiveContainer></div></div>;
const List = ({ title, rows }: { title: string; rows: string[][] }) => <div className="card p-4"><div className="font-bold mb-2 text-sm">{title}</div>{rows.length ? rows.map(([a, b], i) => <div key={i} className="flex justify-between py-1.5 border-b last:border-0 text-sm" style={{ borderColor: 'var(--line)' }}><span>{i + 1}. {a}</span><span className="muted">{b}</span></div>) : <div className="muted text-sm">No data</div>}</div>;
