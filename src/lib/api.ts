import { NextRequest, NextResponse } from 'next/server';
import { ZodError, ZodTypeAny, z } from 'zod';
import { currentUser, verifyPassword } from './auth';
import { db } from './db';
import { can, isMultiBranch, Permission, Role } from './rbac';
import { rateLimit } from './ratelimit';
import { ValidationError } from './domain/pricing';

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export const forbid = (m = 'Forbidden') => new HttpError(403, m);

export interface Ctx {
  userId: string; role: Role; businessId: string; branchId: string; name: string;
  can: (p: Permission) => boolean; req: NextRequest; params: Record<string, string>;
}

/** Resolve the working branch: staff are pinned to their branch; owners may pick via x-branch-id (validated to their business). */
async function resolveBranch(u: { role: Role; businessId: string | null; branchId: string | null }, req: NextRequest) {
  const asked = req.headers.get('x-branch-id') || new URL(req.url).searchParams.get('branchId');
  if (isMultiBranch(u.role) && asked) {
    const b = await db.branch.findFirst({ where: { id: asked, businessId: u.businessId! } });
    if (!b) throw new HttpError(404, 'Branch not found');
    return b.id;
  }
  if (u.branchId) return u.branchId;
  const first = await db.branch.findFirst({ where: { businessId: u.businessId! }, orderBy: { createdAt: 'asc' } });
  if (!first) throw new HttpError(400, 'No branch configured');
  return first.id;
}

interface Opts<S extends ZodTypeAny> { perm?: Permission | Permission[]; body?: S; limit?: [number, number] }

export function route<S extends ZodTypeAny = ZodTypeAny>(opts: Opts<S>, fn: (ctx: Ctx, body: z.infer<S>) => Promise<unknown>) {
  return async (req: NextRequest, rc: { params: Record<string, string> } = { params: {} }) => {
    try {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
      if (opts.limit && !rateLimit(`${req.nextUrl.pathname}:${ip}`, opts.limit[0], opts.limit[1])) throw new HttpError(429, 'Too many requests');
      const u = await currentUser();
      if (!u || !u.businessId) throw new HttpError(401, 'Not signed in');
      const perms = opts.perm ? (Array.isArray(opts.perm) ? opts.perm : [opts.perm]) : [];
      if (perms.length && !perms.some((p) => can(u.role as Role, p))) throw forbid();
      let body: unknown = undefined;
      if (opts.body) body = opts.body.parse(await req.json().catch(() => ({})));
      const branchId = await resolveBranch(u as { role: Role; businessId: string; branchId: string | null }, req);
      const ctx: Ctx = { userId: u.id, role: u.role as Role, businessId: u.businessId, branchId, name: u.name, can: (p) => can(u.role as Role, p), req, params: rc.params };
      return NextResponse.json((await fn(ctx, body as z.infer<S>)) ?? { ok: true });
    } catch (e) { return errorResponse(e); }
  };
}

/** For public (customer QR) endpoints: no staff session, but still rate-limited and validated. */
export function publicRoute<S extends ZodTypeAny = ZodTypeAny>(opts: { body?: S; limit?: [number, number] }, fn: (req: NextRequest, body: z.infer<S>, params: Record<string, string>) => Promise<unknown>) {
  return async (req: NextRequest, rc: { params: Record<string, string> } = { params: {} }) => {
    try {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
      const [l, w] = opts.limit ?? [60, 60_000];
      if (!rateLimit(`pub:${req.nextUrl.pathname}:${ip}`, l, w)) throw new HttpError(429, 'Too many requests');
      const body = opts.body ? opts.body.parse(await req.json().catch(() => ({}))) : undefined;
      return NextResponse.json((await fn(req, body as z.infer<S>, rc.params)) ?? { ok: true });
    } catch (e) { return errorResponse(e); }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 422 });
  if (e instanceof ZodError) return NextResponse.json({ error: 'Invalid input', issues: e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }, { status: 400 });
  const code = (e as { code?: string }).code;
  if (code === 'P2002') return NextResponse.json({ error: 'Duplicate record' }, { status: 409 });
  if (code === 'P2025') return NextResponse.json({ error: 'Record not found' }, { status: 404 });
  const msg = e instanceof Error ? e.message : 'Server error';
  const business = /^(Insufficient|Payment|Cash|Non-cash|At least|Cannot|Order|Refund|No open|Cash session)/.test(msg);
  if (!business) console.error('[api]', e);
  return NextResponse.json({ error: business ? msg : 'Internal server error' }, { status: business ? 422 : 500 });
}

/** Manager/owner PIN override for sensitive actions a cashier is not allowed to do alone. */
export async function overrideBy(ctx: Ctx, pin: string | undefined, perm: Permission): Promise<string> {
  if (ctx.can(perm)) return ctx.userId;
  if (!pin) throw forbid('Manager approval required');
  if (!rateLimit(`pin:${ctx.userId}`, 5, 5 * 60_000)) throw new HttpError(429, 'Too many PIN attempts');
  const cands = await db.user.findMany({ where: { businessId: ctx.businessId, active: true, role: { in: ['MANAGER', 'OWNER'] }, pin: { not: null } } });
  for (const c of cands) if (c.pin && (await verifyPassword(pin, c.pin))) return c.id;
  throw forbid('Invalid manager PIN');
}
