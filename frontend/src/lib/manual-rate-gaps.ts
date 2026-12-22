import { FX_MAX_RATE_AGE_DAYS } from '@/lib/fx-rate-age';

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `ymd` moved by whole calendar days, read through UTC so no DST shift moves it. */
export function shiftYmd(ymd: string, days: number): string | null {
  const m = YMD.exec(ymd);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * The dates a typed rate is needed on so a run of days with no rate converts.
 *
 * A stored rate answers for the days after it up to `FX_MAX_RATE_AGE_DAYS`
 * (INV-FX-001), so one rate on the run's first day covers the start of it and
 * the next is asked for one maximum age later, until the run's last day is
 * covered. A rate dated `d` still answers on `d + FX_MAX_RATE_AGE_DAYS`, so
 * the next date is that day (overlapping by one). An unreadable start yields
 * the start alone.
 */
export function datesToCoverRun(start: string, end: string): string[] {
  const dates = [start];
  let coveredTo = shiftYmd(start, FX_MAX_RATE_AGE_DAYS);
  while (coveredTo !== null && coveredTo < end) {
    dates.push(coveredTo);
    coveredTo = shiftYmd(coveredTo, FX_MAX_RATE_AGE_DAYS);
  }
  return dates;
}
