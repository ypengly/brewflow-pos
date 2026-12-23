/** All money math is done in integer minor units (cents) to avoid float drift. */
export const toCents = (v: number | string): number => Math.round(Number(v) * 100);
export const fromCents = (c: number): number => Math.round(c) / 100;
export const fmt = (v: number | string, currency = 'USD', khrRate = 4100): string =>
  currency === 'KHR'
    ? `${Math.round(Number(v) * khrRate).toLocaleString('en-US')}៛`
    : `$${Number(v).toFixed(2)}`;
export const toKhr = (usd: number, rate: number) => Math.round((usd * rate) / 100) * 100;
