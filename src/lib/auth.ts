import { SignJWT } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { db } from './db';

import { COOKIE, secret, readToken, Session } from './token';
export { COOKIE, readToken };
export type { Session };

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export async function createSessionToken(s: Session, hours = 12) {
  return new SignJWT({ ...s }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${hours}h`).sign(secret());
}
export async function setSessionCookie(s: Session) {
  cookies().set(COOKIE, await createSessionToken(s), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 12 });
}
export const clearSessionCookie = () => cookies().delete(COOKIE);

/** Loads the live user row so deactivated accounts / role changes take effect immediately. */
export async function currentUser() {
  const s = await readToken(cookies().get(COOKIE)?.value);
  if (!s) return null;
  const u = await db.user.findUnique({ where: { id: s.uid }, select: { id: true, name: true, email: true, role: true, businessId: true, branchId: true, active: true } });
  return u && u.active ? u : null;
}
