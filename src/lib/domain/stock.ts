export type Unit = 'G' | 'KG' | 'ML' | 'L' | 'PCS';
const BASE: Record<Unit, { base: 'g' | 'ml' | 'pcs'; f: number }> = {
  G: { base: 'g', f: 1 }, KG: { base: 'g', f: 1000 }, ML: { base: 'ml', f: 1 }, L: { base: 'ml', f: 1000 }, PCS: { base: 'pcs', f: 1 },
};
/** Convert qty between compatible units (e.g. 18 G -> 0.018 KG). Throws on incompatible units. */
export function convertUnit(qty: number, from: Unit, to: Unit): number {
  if (BASE[from].base !== BASE[to].base) throw new Error(`Cannot convert ${from} to ${to}`);
  return (qty * BASE[from].f) / BASE[to].f;
}

export interface RecipeLine { ingredientId: string; quantity: number; unit: Unit }
export interface ModifierUse { ingredientId?: string | null; ingredientQty?: number | null; multiplier?: number | null; unit?: Unit }
export interface IngredientMeta { id: string; unit: Unit }

/**
 * Compute ingredient consumption for a sold line: recipe (per size) x quantity,
 * plus modifier add-ons (fixed qty) and multipliers (e.g. "Extra Shot" = x2 on espresso).
 * Result is expressed in each ingredient's stock unit.
 */
export function consumption(
  recipe: RecipeLine[], mods: ModifierUse[], qty: number, meta: Map<string, IngredientMeta>,
): Map<string, number> {
  const out = new Map<string, number>();
  const add = (id: string, q: number) => out.set(id, (out.get(id) ?? 0) + q);
  const mult = new Map<string, number>();
  for (const m of mods) if (m.ingredientId && m.multiplier && !m.ingredientQty) mult.set(m.ingredientId, (mult.get(m.ingredientId) ?? 1) * m.multiplier);
  for (const r of recipe) {
    const ing = meta.get(r.ingredientId); if (!ing) continue;
    add(r.ingredientId, convertUnit(r.quantity, r.unit, ing.unit) * (mult.get(r.ingredientId) ?? 1) * qty);
  }
  for (const m of mods) {
    if (m.ingredientId && m.ingredientQty) {
      const ing = meta.get(m.ingredientId); if (!ing) continue;
      add(m.ingredientId, convertUnit(m.ingredientQty, m.unit ?? ing.unit, ing.unit) * qty);
    }
  }
  return out;
}

export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const isLow = (qty: number, reorder: number) => qty <= reorder;
export function recipeCost(lines: { quantity: number; unit: Unit; stockUnit: Unit; unitCost: number }[]): number {
  return lines.reduce((s, l) => s + convertUnit(l.quantity, l.unit, l.stockUnit) * l.unitCost, 0);
}
export const margin = (price: number, cost: number) => (price > 0 ? ((price - cost) / price) * 100 : 0);
