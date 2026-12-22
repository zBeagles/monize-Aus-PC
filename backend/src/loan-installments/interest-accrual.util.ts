import { addMonthsClamped } from "../common/recurrence";
import { formatYMD, parseYMD } from "../common/ymd-calendar";
import { roundMoney } from "../common/round.util";
import { interestBearingDebt } from "../accounts/dated-offset-balance.util";

/**
 * Daily interest accrual (`docs/specs/loan-daily-interest.md`).
 *
 * A DAILY loan accrues `annual rate / 365` on each day's balance less its
 * offsets, always over a 365-day year (no leap-year adjustment). A payment
 * lowers the balance from the day it is made, so the day of an instalment
 * belongs to the NEXT period: an instalment charges the days
 * `[previous instalment date, this instalment date)`. The interest is summed
 * unrounded and rounded once per instalment.
 */
export const ACCRUAL_DAYS_PER_YEAR = 365;

const MS_PER_DAY = 86_400_000;

function utcMs(ymd: string): number {
  const { y, m, d } = parseYMD(ymd);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from `from` to `to` (`to` exclusive of the count's last day). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcMs(to) - utcMs(from)) / MS_PER_DAY);
}

/** Every date in `[from, to)`, oldest first; empty when `to <= from`. */
export function datesInRange(from: string, to: string): string[] {
  const out: string[] = [];
  const end = utcMs(to);
  for (let t = utcMs(from); t < end; t += MS_PER_DAY) {
    const date = new Date(t);
    out.push(
      formatYMD(
        date.getUTCFullYear(),
        date.getUTCMonth() + 1,
        date.getUTCDate(),
      ),
    );
  }
  return out;
}

/**
 * The instalment date before `date` for a stored cadence, for a loan whose
 * schedule calendar does not know it (the first instalment, a preview), or
 * null for a cadence this does not know. Never a posting date.
 */
export function previousInstalmentDate(
  frequency: string,
  date: string,
): string | null {
  const stepDays = (days: number): string => shiftDays(date, -days);
  switch (frequency) {
    case "WEEKLY":
    case "ACCELERATED_WEEKLY":
      return stepDays(7);
    case "BIWEEKLY":
    case "ACCELERATED_BIWEEKLY":
      return stepDays(14);
    case "SEMIMONTHLY":
    case "SEMI_MONTHLY":
      return stepDays(15);
    case "MONTHLY":
      return addMonthsClamped(date, -1);
    case "QUARTERLY":
      return addMonthsClamped(date, -3);
    case "YEARLY":
      return addMonthsClamped(date, -12);
    default:
      return null;
  }
}

function shiftDays(ymd: string, days: number): string {
  const date = new Date(utcMs(ymd) + days * MS_PER_DAY);
  return formatYMD(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  );
}

/** One day of an accrual: the balance and offset in force and the rate that day. */
export interface AccrualDay {
  readonly debt: number;
  readonly offset: number;
  /** Annual rate in percent. */
  readonly annualRate: number;
}

/** The interest of a run of days, rounded once. */
export function accrueDailyInterest(days: readonly AccrualDay[]): number {
  let total = 0;
  for (const day of days) {
    total +=
      (interestBearingDebt(day.debt, day.offset) * day.annualRate) /
      100 /
      ACCRUAL_DAYS_PER_YEAR;
  }
  return roundMoney(total);
}

/**
 * The interest of `days` days at a constant balance and rate: what a
 * projection, which holds the balance until the next instalment, charges.
 */
export function constantBalanceDailyInterest(
  bearing: number,
  annualRate: number,
  days: number,
): number {
  return roundMoney(
    (Math.max(0, bearing) * annualRate * Math.max(0, days)) /
      100 /
      ACCRUAL_DAYS_PER_YEAR,
  );
}
