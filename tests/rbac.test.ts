import { describe, it, expect } from 'vitest';
import { can, ROLE_PERMISSIONS, PERMISSIONS } from '@/lib/rbac';
describe('role permissions', () => {
  it('cashier cannot manage menu, approve refunds/discounts or see all-branch reports', () => {
    for (const p of ['menu.manage', 'refund.approve', 'discount.approve', 'report.all', 'inventory.manage', 'user.manage'] as const) expect(can('CASHIER', p)).toBe(false);
    expect(can('CASHIER', 'payment.process')).toBe(true); expect(can('CASHIER', 'refund.process')).toBe(true);
  });
  it('barista/kitchen only see and update tickets', () => {
    for (const r of ['BARISTA', 'KITCHEN'] as const) { expect(can(r, 'kds.update')).toBe(true); expect(can(r, 'payment.process')).toBe(false); expect(can(r, 'order.create')).toBe(false); }
  });
  it('manager approves but cannot change business settings; owner can', () => {
    expect(can('MANAGER', 'refund.approve')).toBe(true); expect(can('MANAGER', 'business.settings')).toBe(false); expect(can('OWNER', 'business.settings')).toBe(true); expect(can('OWNER', 'report.all')).toBe(true);
  });
  it('super admin is platform-only and has no tenant data permissions', () => {
    expect(ROLE_PERMISSIONS.SUPER_ADMIN).toEqual(['platform.manage', 'audit.read']);
  });
  it('every role permission is a known permission', () => {
    for (const perms of Object.values(ROLE_PERMISSIONS)) for (const p of perms) expect(PERMISSIONS).toContain(p);
  });
});
