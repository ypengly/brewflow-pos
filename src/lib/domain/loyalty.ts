export interface LoyaltyCfg { pointsPerUnit: number; pointValue: number }
export const TIERS = [
  { name: 'Bronze', minSpend: 0, multiplier: 1 },
  { name: 'Silver', minSpend: 200, multiplier: 1.25 },
  { name: 'Gold', minSpend: 600, multiplier: 1.5 },
] as const;

export const tierFor = (lifetimeSpend: number) => [...TIERS].reverse().find((t) => lifetimeSpend >= t.minSpend)!;
export function pointsEarned(eligibleTotal: number, cfg: LoyaltyCfg, lifetimeSpend = 0): number {
  if (eligibleTotal <= 0) return 0;
  return Math.floor(eligibleTotal * cfg.pointsPerUnit * tierFor(lifetimeSpend).multiplier);
}
/** Convert points to a money discount (in cents), capped by balance and by the order total. */
export function redeemValueCents(points: number, balance: number, cfg: LoyaltyCfg, orderTotalCents: number) {
  if (points <= 0) return { points: 0, cents: 0 };
  if (points > balance) throw new Error('Insufficient loyalty points');
  const maxPoints = Math.floor(orderTotalCents / (cfg.pointValue * 100));
  const use = Math.min(points, maxPoints);
  return { points: use, cents: Math.round(use * cfg.pointValue * 100) };
}
