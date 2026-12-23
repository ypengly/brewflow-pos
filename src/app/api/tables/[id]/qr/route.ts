import QRCode from 'qrcode';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'order.manage_tables' }, async (c) => {
  const t = await db.cafeTable.findFirst({ where: { id: c.params.id, branchId: c.branchId } });
  if (!t) throw new HttpError(404, 'Table not found');
  const url = `${process.env.APP_URL ?? 'http://localhost:3000'}/t/${t.qrToken}`;
  return { label: t.label, url, dataUrl: await QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M' }) };
});
