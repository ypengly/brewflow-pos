import { describe, it, expect } from 'vitest';
import { buildReport } from '@/lib/domain/reports';
const sale = (o: Partial<Parameters<typeof buildReport>[0]['sales'][0]> & { id: string }) => ({ branchId: 'b1', branchName: 'Main', userId: 'u1', userName: 'Sok', createdAt: new Date('2026-01-05T03:15:00Z'), subtotal: 10, discountTotal: 0, taxTotal: 1, total: 11, costTotal: 3, items: [{ productId: 'p1', categoryId: 'c1', name: 'Latte', quantity: 2, lineTotal: 10, lineCost: 3 }], ...o });
describe('reports from real transaction records', () => {
  const r = buildReport({
    sales: [sale({ id: 's1' }), sale({ id: 's2', createdAt: new Date('2026-01-05T10:00:00Z'), total: 22, taxTotal: 2, costTotal: 6, discountTotal: 1, userName: 'Dara', items: [{ productId: 'p2', categoryId: 'c2', name: 'Croissant', quantity: 4, lineTotal: 20, lineCost: 6 }] })],
    refunds: [{ amount: 3, createdAt: new Date() }], payments: [{ method: 'CASH', amount: 11 }, { method: 'KHQR', amount: 22 }],
    expenses: [{ amount: 5 }], wasteCost: 1.5, purchaseCost: 40, categories: new Map([['c1', 'Coffee'], ['c2', 'Bakery']]), kind: new Map([['p1', 'drink'], ['p2', 'food']]),
  });
  it('separates revenue, gross profit and net profit', () => {
    expect(r.totals.revenue).toBe(33); expect(r.totals.netSales).toBe(27); expect(r.totals.cogs).toBe(9);
    expect(r.totals.grossProfit).toBe(18); expect(r.totals.operatingExpenses).toBe(5); expect(r.totals.netProfit).toBe(11.5);
  });
  it('counts orders, aov, items', () => { expect(r.totals.orders).toBe(2); expect(r.totals.averageOrderValue).toBe(16.5); expect(r.totals.itemsSold).toBe(6); });
  it('groups by category, payment, cashier', () => {
    expect(r.byCategory.map((x) => x.name)).toEqual(['Bakery', 'Coffee']); expect(r.byPayment[0]).toEqual({ name: 'KHQR', value: 22 }); expect(r.byCashier).toHaveLength(2);
  });
  it('best sellers by kind and hourly buckets in Cambodia time', () => {
    expect(r.bestDrinks[0].name).toBe('Latte'); expect(r.bestFood[0].name).toBe('Croissant');
    expect(r.hourly[10].orders).toBe(1); expect(r.hourly[17].orders).toBe(1); // 03:15Z -> 10:15, 10:00Z -> 17:00
  });
});
