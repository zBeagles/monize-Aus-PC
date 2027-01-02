const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whole calendar days from `from` to `to` (both `YYYY-MM-DD`), or null when either is not a date. */
function daysBetweenYmd(from: string, to: string): number | null {
  const a = YMD.exec(from);
  const b = YMD.exec(to);
  if (!a || !b) return null;
  // Read from the digits through UTC, so no timezone or DST shift moves a day.
  const start = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const end = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((end - start) / 86_400_000);
}

/**
 * The oldest stored exchange rate the client converts at, in whole days.
 *
 * Mirrors the backend's `FX_MAX_RATE_AGE_DAYS`
 * (`backend/src/common/time-series/fx-rate-resolver.ts`, INV-FX-001) and is held
 * to it by `fx-rate-age.contract.test.ts`. A rate older than this is unknown,
 * not a rate: the client shows "no rate" rather than converting at it.
 */
export const FX_MAX_RATE_AGE_DAYS = 45;

/**
 * True when `rateDate` (`YYYY-MM-DD`) is more than `FX_MAX_RATE_AGE_DAYS` before
 * `todayYmd` (the user's financial today, `useFinancialToday()`). A rate dated
 * after today is not stale. An unreadable date is stale: it cannot be shown to
 * be inside the bound.
 */
export function isFxRateStale(rateDate: string, todayYmd: string): boolean {
  const age = daysBetweenYmd(rateDate.slice(0, 10), todayYmd);
  if (age === null) return true;
  return age > FX_MAX_RATE_AGE_DAYS;
}
