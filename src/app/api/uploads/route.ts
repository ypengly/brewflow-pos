import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import { route, HttpError } from '@/lib/api';
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
/** Product image upload. Uses Supabase Storage (REST) when configured, otherwise local /public/uploads. */
export const POST = route({ perm: 'menu.manage', limit: [30, 60_000] }, async (c) => {
  const f = (await c.req.formData()).get('file');
  if (!(f instanceof File)) throw new HttpError(400, 'No file');
  const ext = TYPES[f.type]; if (!ext) throw new HttpError(415, 'Only JPEG, PNG or WebP images');
  if (f.size > 2 * 1024 * 1024) throw new HttpError(413, 'Image must be under 2 MB');
  const buf = Buffer.from(await f.arrayBuffer());
  const magic = buf.subarray(0, 4).toString('hex'); // verify real image bytes, not just the declared type
  if (!(magic.startsWith('ffd8') || magic === '89504e47' || (buf.subarray(0, 4).toString() === 'RIFF'))) throw new HttpError(415, 'File is not a valid image');
  const name = `${c.businessId}/${crypto.randomUUID()}.${ext}`;
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_BUCKET = 'menu' } = process.env;
  if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${SUPABASE_BUCKET}/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, 'Content-Type': f.type }, body: buf });
    if (!r.ok) throw new HttpError(502, 'Image storage failed');
    return { url: `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_BUCKET}/${name}` };
  }
  const file = path.join(process.cwd(), 'public', 'uploads', name);
  await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, buf);
  return { url: `/uploads/${name}` };
});
