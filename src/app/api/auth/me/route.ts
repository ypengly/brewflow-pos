import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { ROLE_PERMISSIONS, Role } from '@/lib/rbac';
export async function GET() {
  const u = await currentUser();
  if (!u) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const branches = u.businessId ? await db.branch.findMany({ where: { businessId: u.businessId, active: true, ...(u.role === 'OWNER' ? {} : { id: u.branchId ?? undefined }) }, select: { id: true, name: true } }) : [];
  const business = u.businessId ? await db.business.findUnique({ where: { id: u.businessId }, include: { settings: true } }) : null;
  return NextResponse.json({ ...u, permissions: ROLE_PERMISSIONS[u.role as Role], branches, business: business && { id: business.id, name: business.name, settings: business.settings } });
}
