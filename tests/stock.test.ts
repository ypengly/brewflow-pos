import { describe, it, expect } from 'vitest';
import { consumption, convertUnit, recipeCost, margin, Unit } from '@/lib/domain/stock';
import { pointsEarned, redeemValueCents, tierFor } from '@/lib/domain/loyalty';
import { routeToStations, canTransition, isDelayed } from '@/lib/domain/kds';

const meta = new Map<string, { id: string; unit: Unit }>([
  ['beans', { id: 'beans', unit: 'KG' }], ['milk', { id: 'milk', unit: 'L' }], ['ice', { id: 'ice', unit: 'KG' }],
  ['cup', { id: 'cup', unit: 'PCS' }], ['oat', { id: 'oat', unit: 'L' }],
]);
const recipe = [
  { ingredientId: 'beans', quantity: 18, unit: 'G' as Unit }, { ingredientId: 'milk', quantity: 200, unit: 'ML' as Unit },
  { ingredientId: 'ice', quantity: 150, unit: 'G' as Unit }, { ingredientId: 'cup', quantity: 1, unit: 'PCS' as Unit },
];

describe('unit conversion', () => {
  it('g<->kg, ml<->l', () => { expect(convertUnit(18, 'G', 'KG')).toBeCloseTo(0.018); expect(convertUnit(2, 'L', 'ML')).toBe(2000); });
  it('rejects incompatible', () => expect(() => convertUnit(1, 'G', 'ML')).toThrow());
});

describe('recipe-based stock deduction', () => {
  it('iced latte x2', () => {
    const c = consumption(recipe, [], 2, meta);
    expect(c.get('beans')).toBeCloseTo(0.036); expect(c.get('milk')).toBeCloseTo(0.4); expect(c.get('cup')).toBe(2);
  });
  it('extra shot multiplier doubles espresso only', () => {
    const c = consumption(recipe, [{ ingredientId: 'beans', multiplier: 2 }], 1, meta);
    expect(c.get('beans')).toBeCloseTo(0.036); expect(c.get('milk')).toBeCloseTo(0.2);
  });
  it('oat milk modifier consumes its own ingredient', () => {
    const c = consumption(recipe, [{ ingredientId: 'oat', ingredientQty: 200, unit: 'ML' }], 1, meta);
    expect(c.get('oat')).toBeCloseTo(0.2);
  });
  it('cost and margin', () => {
    const cost = recipeCost([{ quantity: 18, unit: 'G', stockUnit: 'KG', unitCost: 20 }, { quantity: 200, unit: 'ML', stockUnit: 'L', unitCost: 1.5 }]);
    expect(cost).toBeCloseTo(0.66); expect(margin(3, cost)).toBeCloseTo(78);
  });
});

describe('loyalty', () => {
  const cfg = { pointsPerUnit: 1, pointValue: 0.05 };
  it('earns points with tier multiplier', () => { expect(pointsEarned(10, cfg, 0)).toBe(10); expect(pointsEarned(10, cfg, 700)).toBe(15); });
  it('tiers', () => { expect(tierFor(0).name).toBe('Bronze'); expect(tierFor(250).name).toBe('Silver'); });
  it('redeems within balance and capped by order total', () => {
    expect(redeemValueCents(40, 100, cfg, 1000)).toEqual({ points: 40, cents: 200 });
    expect(redeemValueCents(500, 600, cfg, 300)).toEqual({ points: 60, cents: 300 });
    expect(() => redeemValueCents(50, 10, cfg, 1000)).toThrow(/Insufficient/);
  });
});

describe('kitchen routing', () => {
  it('splits by station and skips NONE', () => {
    const m = routeToStations([
      { orderItemId: '1', name: 'Latte', quantity: 1, station: 'BARISTA' },
      { orderItemId: '2', name: 'Croissant', quantity: 1, station: 'KITCHEN' },
      { orderItemId: '3', name: 'Bottled water', quantity: 1, station: 'NONE' },
    ]);
    expect([...m.keys()].sort()).toEqual(['BARISTA', 'KITCHEN']);
  });
  it('status workflow', () => {
    expect(canTransition('NEW', 'ACCEPTED')).toBe(true); expect(canTransition('NEW', 'READY')).toBe(false);
    expect(canTransition('SERVED', 'CANCELLED')).toBe(false);
  });
  it('delayed alert', () => {
    const t0 = new Date('2026-01-01T10:00:00Z');
    expect(isDelayed(t0, 'PREPARING', 10, new Date('2026-01-01T10:11:00Z'))).toBe(true);
    expect(isDelayed(t0, 'READY', 10, new Date('2026-01-01T10:30:00Z'))).toBe(false);
  });
});
