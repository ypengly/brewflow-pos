import { publicRoute, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { loadMenu } from '@/lib/services/menu';
/** Public mobile menu for a table QR code. Exposes only the menu: no staff data, no other customers' orders. */
export const GET = publicRoute({ limit: [60, 60_000] }, async (_r, _b, p) => {
  const t = await db.cafeTable.findUnique({ where: { qrToken: p.token }, include: { branch: { include: { business: { include: { settings: true } } } } } });
  if (!t || !t.branch.active) throw new HttpError(404, 'Table not found');
  const s = t.branch.business.settings!;
  if (!s.qrOrderingEnabled) throw new HttpError(403, 'QR ordering is not enabled at this café');
  const menu = await loadMenu(t.branch.businessId, t.branchId);
  return { cafe: t.branch.business.name, branch: t.branch.name, table: t.label, payFirst: s.qrPayFirst, requireApproval: s.qrRequireApproval, khrRate: Number(s.khrRate), taxRate: Number(s.taxRate), categories: menu.categories.map((c) => ({ id: c.id, name: c.name, nameKm: c.nameKm })), products: menu.products };
});
