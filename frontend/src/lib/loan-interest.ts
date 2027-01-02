/**
 * How a period's interest is charged (docs/specs/loan-daily-interest.md).
 *
 * DAILY accrues annual rate / 365 on each day's balance less offsets over a
 * 365-day year; a projection holds the balance between instalments, so a
 * period is the bearing balance for the days since the previous instalment.
 * MONTHLY prices each instalment once at the periodic rate. The first row has
 * no previous instalment date in the engine, so it takes the periodic rate,
 * which is the same figure for a 365 / periods-per-year day period.
 * The server (`backend/src/loan-installments/interest-accrual.util.ts`) is
 * the same rule over the real ledger.
 */

import { interestBearingBalance } from '@/lib/loan-offset';

export type InterestAccrual = 'DAILY' | 'MONTHLY';

export const ACCRUAL_DAYS_PER_YEAR = 365;

/**
 * The loan's accrual as the server states it. Every account row carries one
 * (the column defaults to DAILY); a row without it predates the column, so it
 * keeps the monthly rule rather than guessing.
 */
export function accrualOf(account: {
  interestAccrual?: InterestAccrual | null;
  accountType?: string;
  mortgageType?: string;
}): InterestAccrual {
  // Interest Only is always charged by the day, as the server prices it.
  if (account.accountType === 'MORTGAGE' && account.mortgageType === 'INTEREST_ONLY') return 'DAILY';
  return account.interestAccrual === 'DAILY' ? 'DAILY' : 'MONTHLY';
}

function daysBetweenIso(from: string, to: string): number {
  const ms = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

/** The date one payment cadence before `ymd` (month cadences clamp to the month's end). */
export function previousInstalmentDate(frequency: string, ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[frequency];
  let date: Date;
  if (months !== undefined) {
    const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
    date = new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay)));
  } else {
    const days = frequency.endsWith('BIWEEKLY') ? 14 : frequency.endsWith('WEEKLY') ? 7 : 15;
    date = new Date(Date.UTC(y, m - 1, d - days));
  }
  return date.toISOString().slice(0, 10);
}

/** One period's unrounded interest. `accrual` undefined is MONTHLY, so callers opt in. */
export function periodInterest(args: {
  balance: number;
  offsetBalance: number | null | undefined;
  periodicRate: number;
  annualRate: number;
  accrual: InterestAccrual | undefined;
  previousDate: string | null;
  rowDate: string;
}): number {
  const bearing = interestBearingBalance(args.balance, args.offsetBalance);
  if (args.accrual === 'DAILY' && args.previousDate !== null) {
    const days = Math.max(0, daysBetweenIso(args.previousDate, args.rowDate));
    return (bearing * args.annualRate * days) / 100 / ACCRUAL_DAYS_PER_YEAR;
  }
  return bearing * args.periodicRate;
}
