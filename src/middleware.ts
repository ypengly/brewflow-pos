import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, readToken } from '@/lib/token';

const PUBLIC = ['/login', '/t/', '/r/', '/api/', '/_next', '/uploads', '/favicon', '/manifest', '/sw.js', '/icon'];
/** Page gatekeeper. API routes enforce their own authentication and permissions server-side. */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const s = await readToken(req.cookies.get(COOKIE)?.value);
  if (!s) { const u = req.nextUrl.clone(); u.pathname = '/login'; u.searchParams.set('next', pathname); return NextResponse.redirect(u); }
  if (pathname.startsWith('/platform') && s.role !== 'SUPER_ADMIN') return NextResponse.redirect(new URL('/', req.url));
  if (pathname === '/' ) { const u = req.nextUrl.clone(); u.pathname = s.role === 'SUPER_ADMIN' ? '/platform' : s.role === 'CASHIER' ? '/pos' : s.role === 'BARISTA' || s.role === 'KITCHEN' ? '/kds' : '/dashboard'; return NextResponse.redirect(u); }
  return NextResponse.next();
}
export const config = { matcher: ['/((?!_next/static|_next/image|.*\\..*).*)'] };
