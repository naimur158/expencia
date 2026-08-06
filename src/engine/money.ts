/**
 * Money helpers.
 *
 * Amounts are plain numbers in major units (taka). Every arithmetic result
 * that lands in the database goes through `round2` so repeated add/subtract
 * cycles can't drift into 1199.9999999999998 territory.
 */

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Clamp to >= 0 and round. Used everywhere a balance is recomputed. */
export function clampMoney(n: number): number {
  return round2(Math.max(0, n));
}

export function sum(values: number[]): number {
  return round2(values.reduce((a, b) => a + b, 0));
}

/** Money is "equal" if within half a poisha — guards float comparisons. */
export function eq(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

export function gte(a: number, b: number): boolean {
  return a > b || eq(a, b);
}

export function formatMoney(n: number, currency = '৳'): string {
  const rounded = round2(n);
  const hasPaisa = !eq(rounded, Math.trunc(rounded));
  return (
    currency +
    rounded.toLocaleString('en-US', {
      minimumFractionDigits: hasPaisa ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

/** "৳1.2k" for tight spaces like chart axes and chips. */
export function formatCompact(n: number, currency = '৳'): string {
  const abs = Math.abs(n);
  if (abs >= 100_000) return currency + (n / 100_000).toFixed(1) + 'L';
  if (abs >= 1_000) return currency + (n / 1_000).toFixed(1) + 'k';
  return formatMoney(n, currency);
}

export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}
