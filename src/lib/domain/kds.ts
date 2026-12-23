export type Station = 'BARISTA' | 'KITCHEN' | 'NONE';
export type TicketStatus = 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';
export interface RoutableItem { orderItemId: string; name: string; quantity: number; station: Station; detail?: string; notes?: string }

/** Group order items into one ticket per station; NONE-station items (e.g. packaged goods) get no ticket. */
export function routeToStations(items: RoutableItem[]): Map<Exclude<Station, 'NONE'>, RoutableItem[]> {
  const m = new Map<Exclude<Station, 'NONE'>, RoutableItem[]>();
  for (const it of items) { if (it.station === 'NONE') continue; m.set(it.station, [...(m.get(it.station) ?? []), it]); }
  return m;
}
const FLOW: TicketStatus[] = ['NEW', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'];
export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  if (to === 'CANCELLED') return from !== 'SERVED';
  const a = FLOW.indexOf(from); const b = FLOW.indexOf(to);
  return a >= 0 && b === a + 1;
}
export const isDelayed = (createdAt: Date, status: TicketStatus, limitMin: number, now = new Date()) =>
  ['NEW', 'ACCEPTED', 'PREPARING'].includes(status) && (now.getTime() - createdAt.getTime()) / 60000 > limitMin;
export const describeModifiers = (mods: { groupName: string; name: string }[]) => mods.map((m) => `${m.groupName}: ${m.name}`).join(' · ');
