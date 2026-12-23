import { NextResponse } from 'next/server';
import { z } from 'zod';
import { currentUser, hashPassword } from '@/lib/auth';
import { db } from '@/lib/db';
import { errorResponse, HttpError } from '@/lib/api';
import { audit } from '@/lib/audit';
async function admin() { const u = await currentUser(); if (!u || u.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Forbidden'); return u; }
export async function GET() {
  try { await admin();
    const list = await db.business.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { branches: true, users: true } } } });
    const since = new Date(Date.now() - 30 * 86400000);
    const sales = await db.sale.groupBy({ by: ['businessId'], where: { createdAt: { gte: since } }, _sum: { total: true }, _count: true });
    return NextResponse.json(list.map((b) => { const s = sales.find((x) => x.businessId === b.id); return { id: b.id, name: b.name, slug: b.slug, plan: b.plan, active: b.active, branches: b._count.branches, users: b._count.users, orders30d: s?._count ?? 0, revenue30d: Number(s?._sum.total ?? 0) }; }));
  } catch (e) { return errorResponse(e); }
}
export async function POST(req: Request) {
  try { const u = await admin();
    const b = z.object({ name: z.string().min(2), slug: z.string().regex(/^[a-z0-9-]{3,30}$/), plan: z.string().default('starter'), ownerName: z.string().min(2), ownerEmail: z.string().email(), ownerPassword: z.string().min(8) }).parse(await req.json());
    const biz = await db.business.create({ data: { name: b.name, slug: b.slug, plan: b.plan, settings: { create: {} }, branches: { create: { name: 'Main branch', registers: { create: { name: 'Main register' } } } } }, include: { branches: true } });
    await db.user.create({ data: { name: b.ownerName, email: b.ownerEmail.toLowerCase(), role: 'OWNER', businessId: biz.id, passwordHash: await hashPassword(b.ownerPassword) } });
    await audit({ userId: u.id }, 'platform.business.create', 'Business', biz.id);
    return NextResponse.json({ id: biz.id });
  } catch (e) { return errorResponse(e); }
}
export async function PATCH(req: Request) {
  try { await admin(); const b = z.object({ id: z.string().uuid(), active: z.boolean().optional(), plan: z.string().optional() }).parse(await req.json());
    await db.business.update({ where: { id: b.id }, data: { active: b.active, plan: b.plan } }); return NextResponse.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
