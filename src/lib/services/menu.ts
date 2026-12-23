import { db } from '../db';
import { isHappyHour } from '../domain/pricing';

/** Branch-aware menu with effective prices; used by POS, offline cache and QR ordering. */
export async function loadMenu(businessId: string, branchId: string) {
  const [categories, products] = await Promise.all([
    db.category.findMany({ where: { businessId, active: true }, orderBy: [{ sort: 'asc' }, { name: 'asc' }] }),
    db.product.findMany({
      where: { businessId, active: true }, orderBy: { name: 'asc' },
      include: { variants: { orderBy: { sort: 'asc' } }, modifierGroups: { orderBy: { sort: 'asc' }, include: { group: { include: { modifiers: { where: { active: true }, orderBy: { sort: 'asc' } } } } } }, branchPrices: { where: { branchId } } },
    }),
  ]);
  return {
    categories,
    products: products.filter((p) => !(p.branchPrices[0] && !p.branchPrices[0].available)).map((p) => {
      const base = p.branchPrices[0]?.price != null ? Number(p.branchPrices[0].price) : Number(p.price);
      const hh = p.happyHourPrice != null && isHappyHour(p.happyHourStart, p.happyHourEnd);
      return {
        id: p.id, categoryId: p.categoryId, name: p.name, nameKm: p.nameKm, sku: p.sku, barcode: p.barcode, description: p.description, imageUrl: p.imageUrl,
        price: hh ? Math.min(base, Number(p.happyHourPrice)) : base, happyHour: hh, featured: p.featured, seasonal: p.seasonal, available: p.available, station: p.station,
        variants: p.variants.map((v) => ({ id: v.id, name: v.name, priceDelta: Number(v.priceDelta) })),
        groups: p.modifierGroups.map(({ group: g }) => ({ id: g.id, name: g.name, required: g.required, minSelect: g.minSelect, maxSelect: g.maxSelect, modifiers: g.modifiers.map((m) => ({ id: m.id, name: m.name, priceDelta: Number(m.priceDelta), isDefault: m.isDefault })) })),
      };
    }),
    generatedAt: new Date().toISOString(),
  };
}
