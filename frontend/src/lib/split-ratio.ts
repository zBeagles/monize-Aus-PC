import { roundToDecimals } from '@/lib/format';

/** Share quantities carry at most 8 decimal places (the server's quantity scale). */
export const SPLIT_RATIO_DECIMALS = 8;

/**
 * The ratio a SPLIT posts for new and old share counts, rounded to the
 * quantity scale the server accepts. An unrounded quotient (e.g. 1234.567 /
 * 1789.123) has more places than the server allows and is refused.
 * Returns 0 when either count is missing or the old count is not positive.
 */
export function splitRatioFor(newShares: number, oldShares: number): number {
  if (!Number.isFinite(newShares) || !Number.isFinite(oldShares) || oldShares <= 0) {
    return 0;
  }
  return roundToDecimals(newShares / oldShares, SPLIT_RATIO_DECIMALS);
}
