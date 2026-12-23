import { NextRequest } from 'next/server';
import { currentUser } from '@/lib/auth';
import { subscribe, branchChannel } from '@/lib/events';
import { can, Role } from '@/lib/rbac';
import { db } from '@/lib/db';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
/** Server-Sent Events: pushes "ticket"/"order" events for the user's branch. Client also polls as a fallback. */
export async function GET(req: NextRequest) {
  const u = await currentUser();
  if (!u || !u.businessId || !can(u.role as Role, 'kds.view')) return new Response('Unauthorized', { status: 401 });
  let branchId = u.branchId;
  const asked = req.nextUrl.searchParams.get('branchId');
  if (asked && u.role === 'OWNER' && (await db.branch.findFirst({ where: { id: asked, businessId: u.businessId } }))) branchId = asked;
  if (!branchId) branchId = (await db.branch.findFirst({ where: { businessId: u.businessId }, orderBy: { createdAt: 'asc' } }))?.id ?? null;
  if (!branchId) return new Response('No branch', { status: 400 });
  const enc = new TextEncoder(); let off: () => void = () => {}; let hb: ReturnType<typeof setInterval>;
  const stream = new ReadableStream({
    start(ctl) {
      ctl.enqueue(enc.encode('retry: 3000\n\n'));
      off = subscribe(branchChannel(branchId!), (e) => ctl.enqueue(enc.encode(`event: ${e.type}\ndata: ${JSON.stringify(e.data ?? {})}\n\n`)));
      hb = setInterval(() => { try { ctl.enqueue(enc.encode(': ping\n\n')); } catch { /* closed */ } }, 20000);
      req.signal.addEventListener('abort', () => { off(); clearInterval(hb); try { ctl.close(); } catch { /* */ } });
    },
    cancel() { off(); clearInterval(hb); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' } });
}
