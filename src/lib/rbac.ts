export type Role = 'SUPER_ADMIN' | 'OWNER' | 'MANAGER' | 'CASHIER' | 'BARISTA' | 'KITCHEN';

export const PERMISSIONS = [
  'platform.manage', 'business.settings', 'branch.manage', 'user.manage', 'menu.read', 'menu.manage',
  'order.create', 'order.read', 'order.cancel', 'order.manage_tables', 'payment.process', 'payment.verify',
  'discount.apply', 'discount.approve', 'refund.process', 'refund.approve',
  'kds.view', 'kds.update', 'inventory.read', 'inventory.manage', 'purchase.manage', 'customer.manage',
  'report.branch', 'report.all', 'shift.manage', 'cash.manage', 'audit.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MANAGER: Permission[] = [
  'branch.manage', 'menu.read', 'menu.manage', 'order.create', 'order.read', 'order.cancel', 'order.manage_tables', 'payment.process',
  'payment.verify', 'discount.apply', 'discount.approve', 'refund.process', 'refund.approve', 'kds.view', 'kds.update',
  'inventory.read', 'inventory.manage', 'purchase.manage', 'customer.manage', 'report.branch', 'shift.manage', 'cash.manage', 'user.manage',
];
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: ['platform.manage', 'audit.read'],
  OWNER: [...MANAGER, 'business.settings', 'report.all', 'audit.read'],
  MANAGER,
  CASHIER: ['menu.read', 'order.create', 'order.read', 'order.manage_tables', 'payment.process', 'discount.apply', 'refund.process', 'kds.view', 'customer.manage', 'shift.manage', 'cash.manage', 'inventory.read'],
  BARISTA: ['menu.read', 'kds.view', 'kds.update', 'order.read', 'shift.manage'],
  KITCHEN: ['menu.read', 'kds.view', 'kds.update', 'order.read', 'shift.manage'],
};
export const can = (role: Role, perm: Permission) => ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
/** Roles whose users may see every branch in their business. */
export const isMultiBranch = (role: Role) => role === 'OWNER' || role === 'SUPER_ADMIN';
/** Cashier discount ceiling (percent). Anything above needs a manager override. */
export const CASHIER_MAX_DISCOUNT_PERCENT = 10;
