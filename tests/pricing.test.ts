import { describe, it, expect } from 'vitest';
import { priceLine, priceOrder, validateSelection, isHappyHour, ValidationError, GroupDef } from '@/lib/domain/pricing';

const groups: GroupDef[] = [
  { id: 'size', name: 'Size', required: true, minSelect: 1, maxSelect: 1, modifiers: [
    { id: 's', groupId: 'size', name: 'Small', priceDelta: 0 }, { id: 'l', groupId: 'size', name: 'Large', priceDelta: 1 } ] },
  { id: 'syr', name: 'Syrup', required: false, minSelect: 0, maxSelect: 2, modifiers: [
    { id: 'v', groupId: 'syr', name: 'Vanilla', priceDelta: 0.5 }, { id: 'c', groupId: 'syr', name: 'Caramel', priceDelta: 0.5 }, { id: 'h', groupId: 'syr', name: 'Hazelnut', priceDelta: 0.75 } ] },
];

describe('modifier validation & pricing', () => {
  it('requires required groups', () => expect(() => validateSelection(groups, [])).toThrow(ValidationError));
  it('enforces max selections', () => expect(() => validateSelection(groups, ['s', 'v', 'c', 'h'])).toThrow(/at most 2/));
  it('rejects unknown modifiers', () => expect(() => validateSelection(groups, ['s', 'zzz'])).toThrow(/not available/));
  it('ignores duplicate ids', () => expect(validateSelection(groups, ['s', 's'])).toHaveLength(1));
  it('prices iced latte with large + vanilla', () => {
    const sel = validateSelection(groups, ['l', 'v']);
    const l = priceLine({ basePrice: 3, quantity: 2, selected: sel });
    expect(l.unitCents).toBe(450); expect(l.totalCents).toBe(900);
  });
  it('applies item percent and fixed discounts, never below zero', () => {
    expect(priceLine({ basePrice: 3, quantity: 1, selected: [], discountType: 'PERCENT', discountValue: 10 }).totalCents).toBe(270);
    expect(priceLine({ basePrice: 3, quantity: 1, selected: [], discountType: 'FIXED', discountValue: 5 }).totalCents).toBe(0);
  });
});

describe('order totals', () => {
  const lines = [priceLine({ basePrice: 3, quantity: 2, selected: [] }), priceLine({ basePrice: 2.5, quantity: 1, selected: [] })];
  it('exclusive tax', () => {
    const t = priceOrder({ lines, taxRatePercent: 10, taxInclusive: false });
    expect(t).toEqual({ subtotal: 850, discount: 0, tax: 85, total: 935 });
  });
  it('inclusive tax keeps total', () => {
    const t = priceOrder({ lines, taxRatePercent: 10, taxInclusive: true });
    expect(t.total).toBe(850); expect(t.tax).toBe(77);
  });
  it('order discount before tax', () => {
    const t = priceOrder({ lines, discountType: 'PERCENT', discountValue: 10, taxRatePercent: 10, taxInclusive: false });
    expect(t.discount).toBe(85); expect(t.total).toBe(842);
  });
  it('points discount capped at total', () => {
    expect(priceOrder({ lines, pointsDiscountCents: 99999, taxRatePercent: 0, taxInclusive: false }).total).toBe(0);
  });
  it('avoids float drift', () => {
    const l = priceLine({ basePrice: 0.1, quantity: 3, selected: [] });
    expect(l.totalCents).toBe(30);
  });
});

describe('happy hour', () => {
  const at = (h: number, m = 0) => { const d = new Date(Date.UTC(2026, 0, 5, h - 7, m)); return d; };
  it('inside/outside window (Cambodia UTC+7)', () => {
    expect(isHappyHour('15:00', '17:00', at(16))).toBe(true);
    expect(isHappyHour('15:00', '17:00', at(17))).toBe(false);
  });
  it('overnight window', () => expect(isHappyHour('22:00', '02:00', at(23))).toBe(true));
});
