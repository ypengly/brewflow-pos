import { toCents, fromCents } from './money';

export interface SaleRow {
  id: string; branchId: string; branchName: string; userId: string | null; userName: string; createdAt: Date;
  subtotal: number; discountTotal: number; taxTotal: number; total: number; costTotal: number;
  items: { productId: string; categoryId: string | null; name: string; quantity: number; lineTotal: number; lineCost: number }[];
}
export interface ReportInput {
  sales: SaleRow[]; refunds: { amount: number; createdAt: Date }[]; payments: { method: string; amount: number }[];
  expenses: { amount: number }[]; wasteCost: number; purchaseCost: number;
  categories: Map<string, string>; kind: Map<string, 'drink' | 'food' | 'other'>; tzOffsetMinutes?: number;
}
const key = (d: Date, off: number) => new Date(d.getTime() + off * 60000).toISOString();

/**
 * Definitions (kept explicit so owners can reconcile):
 *  revenue (gross sales)  = sum of sale totals incl. tax
 *  net sales              = revenue - tax - refunds
 *  gross profit           = net sales - cost of goods sold (recipe cost snapshotted at time of sale)
 *  operating expenses     = recorded expenses (rent, wages, utilities...)
 *  net profit             = gross profit - operating expenses - waste/spoilage
 *  inventory purchases are reported separately; they are cash outflow, not an expense on top of COGS.
 */
export function buildReport(i: ReportInput) {
  const off = i.tzOffsetMinutes ?? 420;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + toCents(b), 0);
  const revenue = sum(i.sales.map((s) => s.total)); const tax = sum(i.sales.map((s) => s.taxTotal));
  const discounts = sum(i.sales.map((s) => s.discountTotal)); const refunds = sum(i.refunds.map((r) => r.amount));
  const cogs = sum(i.sales.map((s) => s.costTotal)); const opex = sum(i.expenses.map((e) => e.amount)); const waste = toCents(i.wasteCost);
  const netSales = revenue - tax - refunds; const gross = netSales - cogs; const net = gross - opex - waste;
  const items = i.sales.flatMap((s) => s.items); const itemsSold = items.reduce((a, b) => a + b.quantity, 0);
  const group = <T,>(rows: T[], k: (r: T) => string, v: (r: T) => number) => { const m = new Map<string, number>(); rows.forEach((r) => m.set(k(r), (m.get(k(r)) ?? 0) + toCents(v(r)))); return m; };
  const out = (m: Map<string, number>) => [...m].map(([name, c]) => ({ name, value: fromCents(c) })).sort((a, b) => b.value - a.value);
  const byProduct = new Map<string, { name: string; qty: number; revenue: number; kind: string }>();
  items.forEach((it) => { const p = byProduct.get(it.productId) ?? { name: it.name, qty: 0, revenue: 0, kind: i.kind.get(it.productId) ?? 'other' }; p.qty += it.quantity; p.revenue += toCents(it.lineTotal); byProduct.set(it.productId, p); });
  const top = (kind: string) => [...byProduct.values()].filter((p) => p.kind === kind).sort((a, b) => b.qty - a.qty).slice(0, 10).map((p) => ({ name: p.name, qty: p.qty, revenue: fromCents(p.revenue) }));
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: 0, orders: 0 }));
  i.sales.forEach((s) => { const h = new Date(s.createdAt.getTime() + off * 60000).getUTCHours(); hours[h].sales += toCents(s.total); hours[h].orders += 1; });
  const days = new Map<string, { revenue: number; cogs: number; orders: number }>();
  i.sales.forEach((s) => { const d = key(s.createdAt, off).slice(0, 10); const x = days.get(d) ?? { revenue: 0, cogs: 0, orders: 0 }; x.revenue += toCents(s.total) - toCents(s.taxTotal); x.cogs += toCents(s.costTotal); x.orders += 1; days.set(d, x); });
  return {
    totals: { revenue: fromCents(revenue), tax: fromCents(tax), discounts: fromCents(discounts), refunds: fromCents(refunds), netSales: fromCents(netSales), cogs: fromCents(cogs), grossProfit: fromCents(gross), grossMarginPct: netSales > 0 ? Math.round((gross / netSales) * 1000) / 10 : 0,
      operatingExpenses: fromCents(opex), wasteSpoilage: fromCents(waste), netProfit: fromCents(net), inventoryPurchases: Math.round(i.purchaseCost * 100) / 100,
      orders: i.sales.length, itemsSold, averageOrderValue: i.sales.length ? fromCents(Math.round(revenue / i.sales.length)) : 0 },
    byCategory: out(group(items, (x) => i.categories.get(x.categoryId ?? '') ?? 'Uncategorized', (x) => x.lineTotal)),
    byPayment: out(group(i.payments, (p) => p.method, (p) => p.amount)),
    byCashier: out(group(i.sales, (s) => s.userName, (s) => s.total)),
    byBranch: out(group(i.sales, (s) => s.branchName, (s) => s.total)),
    bestDrinks: top('drink'), bestFood: top('food'),
    hourly: hours.map((h) => ({ hour: `${String(h.hour).padStart(2, '0')}:00`, sales: fromCents(h.sales), orders: h.orders })),
    daily: [...days].sort().map(([date, d]) => ({ date, revenue: fromCents(d.revenue), orders: d.orders, marginPct: d.revenue > 0 ? Math.round(((d.revenue - d.cogs) / d.revenue) * 1000) / 10 : 0 })),
  };
}
