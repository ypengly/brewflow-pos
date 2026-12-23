import { groupBody } from '@/lib/shared';
import { route, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
export const PUT = route({ perm: 'menu.manage', body: groupBody }, async (c, b) => {
  const g = await db.modifierGroup.findFirst({ where: { id: c.params.id, businessId: c.businessId }, include: { modifiers: true } });
  if (!g) throw new HttpError(404, 'Group not found');
  const { modifiers, ...rest } = b;
  await db.$transaction(async (tx) => {
    await tx.modifierGroup.update({ where: { id: g.id }, data: rest });
    const keep = new Set(modifiers.map((m) => m.id).filter(Boolean));
    // modifiers already used on past sales are deactivated, never deleted, so history stays intact
    for (const old of g.modifiers.filter((m) => !keep.has(m.id))) await tx.modifier.update({ where: { id: old.id }, data: { active: false } });
    for (const [sort, m] of modifiers.entries()) {
      const { id, ...data } = m;
      if (id && g.modifiers.some((x) => x.id === id)) await tx.modifier.update({ where: { id }, data: { ...data, sort } });
      else await tx.modifier.create({ data: { ...data, groupId: g.id, sort } });
    }
  });
});
