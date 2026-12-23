import { jwtVerify } from 'jose';
import type { Role } from './rbac';
/** Edge-safe session token helpers (no Node-only imports) so middleware can use them. */
export const COOKIE = 'bf_session';
export const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set (32+ chars)');
  return new TextEncoder().encode(s);
};
export interface Session { uid: string; bid: string | null; brid: string | null; role: Role }
export async function readToken(token?: string | null): Promise<Session | null> {
  if (!token) return null;
  try { const { payload } = await jwtVerify(token, secret()); return payload as unknown as Session; } catch { return null; }
}
