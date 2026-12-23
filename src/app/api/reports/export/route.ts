import { NextResponse } from 'next/server';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { rangeFromQuery } from '@/lib/services/reporting';
const esc = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // CSV-injection safe
/** CSV export (opens in Excel). ?type=sales | items | inventory */
export const GET = async (req: Parameters<ReturnType<typeof route>>[0], rc: { params: Record<string, string> }) => {
  let csv = ''; let name = 'export';
  const res = await route({ perm: 'report.branch' }, async (c) => {
    const sp = new URL(c.req.url).searchParams; const { from, to } = rangeFromQuery(sp); const type = sp.get('type') ?? 'sales'; name = `${type}-${from.toISOString().slice(0, 10)}`;
    const scope = sp.get('all') === '1' && c.can('report.all') ? {} : { branchId: c.branchId };
    if (type === 'inventory') {
      const rows = await db.inventoryMovement.findMany({ where: { ...scope, createdAt: { gte: from, lt: to } }, orderBy: { createdAt: 'asc' } });
      csv = ['Date,Type,Ingredient,Quantity,Balance after,Reason', ...rows.map((r) => [r.createdAt.toISOString(), r.type, r.ingredientId, Number(r.quantity), Number(r.balanceAfter), r.reason].map(esc).join(','))].join('\n');
    } else {
      const sales = await db.sale.findMany({ where: { businessId: c.businessId, ...scope, createdAt: { gte: from, lt: to } }, include: { items: true }, orderBy: { createdAt: 'asc' } });
      if (type === 'items') csv = ['Invoice,Date,Item,Qty,Unit price,Line total,Line cost', ...sales.flatMap((s) => s.items.map((i) => [s.invoiceNo, s.createdAt.toISOString(), i.name, i.quantity, Number(i.unitPrice), Number(i.lineTotal), Number(i.lineCost)].map(esc).join(',')))].join('\n');
      else csv = ['Invoice,Date,Subtotal,Discount,Tax,Total,Cost,Payment', ...sales.map((s) => [s.invoiceNo, s.createdAt.toISOString(), Number(s.subtotal), Number(s.discountTotal), Number(s.taxTotal), Number(s.total), Number(s.costTotal), s.paymentSummary].map(esc).join(','))].join('\n');
    }
    return { ok: true };
  })(req, rc);
  if (res.status !== 200) return res;
  return new NextResponse('\uFEFF' + csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` } });
};
