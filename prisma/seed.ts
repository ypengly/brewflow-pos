import { PrismaClient, Prisma } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';

const D = (n: number) => new Prisma.Decimal(n);
export const DEMO_PASSWORD = 'Brew@12345';
export const DEMO_PIN = '1234';

/** Seeds master data only (menu, recipes, stock, staff, tables). No fake sales: reports stay empty until real orders exist. */
export async function seed(db: PrismaClient) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10); const pin = await bcrypt.hash(DEMO_PIN, 10);
  const biz = await db.business.create({ data: { name: 'Demo Café', slug: 'demo-cafe', settings: { create: { taxRate: 10, invoicePrefix: 'INV' } } } });
  const mk = async (name: string, tables: string[]) => {
    const b = await db.branch.create({ data: { businessId: biz.id, name, address: 'Phnom Penh', registers: { create: { name: 'Register 1' } } } });
    for (const [i, label] of tables.entries()) await db.cafeTable.create({ data: { branchId: b.id, label, seats: 2 + (i % 3) * 2, x: (i % 4) * 120, y: Math.floor(i / 4) * 120 } });
    return b;
  };
  const main = await mk('Riverside', ['1', '2', '3', '4', '5', '6']); const second = await mk('Central Market', ['A1', 'A2', 'A3', 'A4']);
  const user = (email: string, name: string, role: 'OWNER' | 'MANAGER' | 'CASHIER' | 'BARISTA' | 'KITCHEN', branchId: string | null, withPin = false) =>
    db.user.create({ data: { email, name, role, businessId: biz.id, branchId, passwordHash: hash, pin: withPin ? pin : null, employee: { create: {} } } });
  const owner = await user('owner@demo.cafe', 'Olivia Owner', 'OWNER', null, true);
  const manager = await user('manager@demo.cafe', 'Mara Manager', 'MANAGER', main.id, true);
  const cashier = await user('cashier@demo.cafe', 'Sokha Cashier', 'CASHIER', main.id);
  const barista = await user('barista@demo.cafe', 'Dara Barista', 'BARISTA', main.id);
  const kitchen = await user('kitchen@demo.cafe', 'Vanna Kitchen', 'KITCHEN', main.id);
  await db.user.create({ data: { email: 'admin@brewflow.app', name: 'Platform Admin', role: 'SUPER_ADMIN', passwordHash: hash } });

  const ing = async (name: string, unit: 'G' | 'KG' | 'ML' | 'L' | 'PCS', unitCost: number, reorder: number, stock: number, kind = 'INGREDIENT') => {
    const i = await db.ingredient.create({ data: { businessId: biz.id, name, unit, unitCost: D(unitCost), reorderLevel: D(reorder), kind } });
    for (const b of [main, second]) await db.inventory.create({ data: { branchId: b.id, ingredientId: i.id, quantity: D(stock) } });
    return i;
  };
  const beans = await ing('Coffee beans', 'KG', 22, 2, 20); const milk = await ing('Whole milk', 'L', 1.4, 10, 80); const oat = await ing('Oat milk', 'L', 3.2, 5, 30);
  const iceI = await ing('Ice', 'KG', 0.2, 5, 60); const cup = await ing('Cup 16oz', 'PCS', 0.08, 100, 1000, 'PACKAGING'); const lid = await ing('Lid', 'PCS', 0.03, 100, 1000, 'PACKAGING');
  const vanilla = await ing('Vanilla syrup', 'ML', 0.012, 500, 5000); const caramel = await ing('Caramel syrup', 'ML', 0.012, 500, 5000);
  const tea = await ing('Black tea leaves', 'G', 0.03, 500, 4000); const flour = await ing('Croissant (frozen)', 'PCS', 0.45, 20, 150, 'PRODUCT');
  await db.supplier.create({ data: { businessId: biz.id, name: 'Angkor Coffee Roasters', phone: '+855 12 345 678' } });

  const grp = (name: string, required: boolean, min: number, max: number, mods: { name: string; d?: number; def?: boolean; ingredientId?: string; qty?: number; unit?: 'G' | 'ML' | 'PCS'; mult?: number }[]) =>
    db.modifierGroup.create({ data: { businessId: biz.id, name, required, minSelect: min, maxSelect: max, modifiers: { create: mods.map((m, sort) => ({ name: m.name, priceDelta: D(m.d ?? 0), isDefault: !!m.def, sort, ingredientId: m.ingredientId, ingredientQty: m.qty != null ? D(m.qty) : null, ingredientUnit: m.unit ?? null, ingredientMultiplier: m.mult != null ? D(m.mult) : null })) } } });
  const temp = await grp('Temperature', true, 1, 1, [{ name: 'Hot' }, { name: 'Iced', def: true }, { name: 'Extra Iced' }]);
  const milkG = await grp('Milk', false, 0, 1, [{ name: 'Whole Milk', def: true }, { name: 'Skim Milk' }, { name: 'Oat Milk', d: 0.6, ingredientId: oat.id, qty: 200, unit: 'ML' }, { name: 'Almond Milk', d: 0.6 }, { name: 'Soy Milk', d: 0.5 }]);
  const sugar = await grp('Sugar', false, 0, 1, ['0%', '25%', '50%', '75%', '100%'].map((name) => ({ name, def: name === '100%' })));
  const shots = await grp('Espresso', false, 0, 1, [{ name: 'Single Shot', def: true }, { name: 'Double Shot', d: 0.7, ingredientId: beans.id, mult: 2 }, { name: 'Extra Shot', d: 0.5, ingredientId: beans.id, mult: 1.5 }]);
  const extras = await grp('Extras', false, 0, 4, [{ name: 'Vanilla Syrup', d: 0.5, ingredientId: vanilla.id, qty: 15, unit: 'ML' }, { name: 'Caramel Syrup', d: 0.5, ingredientId: caramel.id, qty: 15, unit: 'ML' }, { name: 'Hazelnut Syrup', d: 0.5 }, { name: 'Whipped Cream', d: 0.6 }, { name: 'Extra Ice', d: 0 }, { name: 'Less Ice', d: 0 }]);

  const cats: Record<string, string> = {};
  for (const [i, n] of ['Coffee', 'Espresso', 'Tea', 'Smoothies', 'Bubble Tea', 'Bakery', 'Desserts', 'Snacks', 'Seasonal Drinks'].entries()) cats[n] = (await db.category.create({ data: { businessId: biz.id, name: n, sort: i } })).id;
  const prod = async (name: string, sku: string, cat: string, price: number, station: 'BARISTA' | 'KITCHEN' | 'NONE', groups: string[], recipe: [string, number, 'G' | 'KG' | 'ML' | 'L' | 'PCS'][], extra: Partial<Prisma.ProductUncheckedCreateInput> = {}, sizes = false) => {
    const p = await db.product.create({ data: { businessId: biz.id, categoryId: cats[cat], name, sku, price: D(price), station, ...extra, modifierGroups: { create: groups.map((groupId, sort) => ({ groupId, sort })) }, variants: sizes ? { create: [{ name: 'Small', priceDelta: D(0), sort: 0 }, { name: 'Medium', priceDelta: D(0.5), sort: 1 }, { name: 'Large', priceDelta: D(1), sort: 2 }] } : undefined }, include: { variants: true } });
    await db.recipe.create({ data: { productId: p.id, items: { create: recipe.map(([ingredientId, quantity, unit]) => ({ ingredientId, quantity: D(quantity), unit })) } } });
    for (const [vname, mult] of sizes ? ([['Small', 0.75], ['Large', 1.25]] as const) : []) {
      const v = p.variants.find((x) => x.name === vname)!;
      await db.recipe.create({ data: { productId: p.id, variantId: v.id, items: { create: recipe.map(([ingredientId, quantity, unit]) => ({ ingredientId, quantity: D(unit === 'PCS' ? quantity : Math.round(quantity * mult * 100) / 100), unit })) } } });
    }
    return p;
  };
  const drinkGroups = [temp.id, milkG.id, sugar.id, shots.id, extras.id];
  const latte = await prod('Iced Latte', 'COF-001', 'Coffee', 3, 'BARISTA', drinkGroups, [[beans.id, 18, 'G'], [milk.id, 200, 'ML'], [iceI.id, 150, 'G'], [cup.id, 1, 'PCS'], [lid.id, 1, 'PCS']], { featured: true, happyHourPrice: D(2.5), happyHourStart: '14:00', happyHourEnd: '16:00' }, true);
  await prod('Cappuccino', 'COF-002', 'Coffee', 3.2, 'BARISTA', drinkGroups, [[beans.id, 18, 'G'], [milk.id, 150, 'ML'], [cup.id, 1, 'PCS'], [lid.id, 1, 'PCS']], {}, true);
  await prod('Americano', 'ESP-001', 'Espresso', 2.5, 'BARISTA', [temp.id, shots.id, sugar.id], [[beans.id, 18, 'G'], [cup.id, 1, 'PCS'], [lid.id, 1, 'PCS']], {}, true);
  await prod('Milk Tea', 'TEA-001', 'Tea', 2.8, 'BARISTA', [temp.id, sugar.id, milkG.id], [[tea.id, 8, 'G'], [milk.id, 120, 'ML'], [cup.id, 1, 'PCS']], { seasonal: false }, true);
  await prod('Butter Croissant', 'BAK-001', 'Bakery', 2.2, 'KITCHEN', [], [[flour.id, 1, 'PCS']]);
  await prod('Bottled Water', 'SNK-001', 'Snacks', 0.8, 'NONE', [], []);
  for (const [n, e] of [['Gold Coffee Mug', 'RET-001']]) await db.product.create({ data: { businessId: biz.id, categoryId: cats.Snacks, name: n, sku: e, price: D(9), station: 'NONE' } });
  for (const [name, phone] of [['Sophea', '+85512000111'], ['Chenda', '+85512000222']]) await db.customer.create({ data: { businessId: biz.id, name, phone } });
  return { biz, main, second, owner, manager, cashier, barista, kitchen, latte, ids: { beans: beans.id, milk: milk.id, oat: oat.id, cup: cup.id, vanilla: vanilla.id, temp: temp.id } };
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  if (await db.business.count()) { console.log('Database already seeded, skipping.'); return; }
  await seed(db);
  console.log(`Seeded. Sign in with owner@demo.cafe / cashier@demo.cafe / manager@demo.cafe / barista@demo.cafe / kitchen@demo.cafe\nPassword: ${DEMO_PASSWORD}  Manager PIN: ${DEMO_PIN}  Super admin: admin@brewflow.app`);
  await db.$disconnect();
}
if (process.argv[1]?.endsWith('seed.ts')) main().catch((e) => { console.error(e); process.exit(1); });
