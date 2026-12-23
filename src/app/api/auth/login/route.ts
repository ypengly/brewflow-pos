import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { setSessionCookie, verifyPassword } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { errorResponse, HttpError } from '@/lib/api';
import { audit } from '@/lib/audit';

const DUMMY = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO5kG5h0v2m1q9m3kV3m3kV3m3kV3m3kW';
export async function POST(req: NextRequest) {
  try {
    const { email, password } = z.object({ email: z.string().email().max(120), password: z.string().min(1).max(200) }).parse(await req.json());
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
    if (!rateLimit(`login:${ip}`, 20, 60_000) || !rateLimit(`login:${email.toLowerCase()}`, 8, 5 * 60_000)) throw new HttpError(429, 'Too many attempts. Try again later');
    const u = await db.user.findUnique({ where: { email: email.toLowerCase() } });
    const ok = await verifyPassword(password, u?.passwordHash ?? DUMMY);
    if (!u || !ok || !u.active) throw new HttpError(401, 'Invalid email or password');
    await setSessionCookie({ uid: u.id, bid: u.businessId, brid: u.branchId, role: u.role });
    await audit({ businessId: u.businessId, branchId: u.branchId, userId: u.id }, 'auth.login', 'User', u.id);
    return NextResponse.json({ id: u.id, name: u.name, role: u.role });
  } catch (e) { return errorResponse(e); }
}
