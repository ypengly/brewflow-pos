import { groupBody } from '@/lib/shared';
import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';
export const GET = route({ perm: 'menu.read' }, (c) => db.modifierGroup.findMany({ where: { businessId: c.businessId }, include: { modifiers: { orderBy: { sort: 'asc' } } }, orderBy: { name: 'asc' } }));
export const POST = route({ perm: 'menu.manage', body: groupBody }, (c, b) => {
  const { modifiers, ...g } = b;
  return db.modifierGroup.create({ data: { ...g, businessId: c.businessId, modifiers: { create: modifiers.map(({ id, ...m }, sort) => ({ ...m, sort })) } } });
});
