import { publicRoute, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { buildReceipt } from '@/lib/services/receipt';
export const GET = publicRoute({ limit: [30, 60_000] }, async (_r, _b, p) => {
  const o = await db.order.findUnique({ where: { accessToken: p.token }, select: { id: true } });
  if (!o) throw new HttpError(404, 'Receipt not found'); return buildReceipt(o.id);
});
