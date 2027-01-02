import type { DailyBalancePoint } from '@/lib/balance-history';
import { sumMoney } from '@/lib/format';

export interface Appreciation {
  /** currentValue - purchaseValue. */
  total: number;
  /** total as a percentage of the purchase value (0 when unknown). */
  totalPercent: number;
  /** Compound annual growth since acquisition, or null when not computable. */
  annualizedPercent: number | null;
}

/**
 * Total and annualized appreciation of an asset since acquisition. The
 * annualized figure needs a positive purchase value and at least a month of
 * holding to be meaningful; otherwise it is null.
 */
export function computeAppreciation(
  currentValue: number,
  purchaseValue: number,
  dateAcquired: string | null,
  today: Date,
): Appreciation {
  const total = Math.round((currentValue - purchaseValue) * 100) / 100;
  const totalPercent = purchaseValue !== 0 ? (total / Math.abs(purchaseValue)) * 100 : 0;

  let annualizedPercent: number | null = null;
  if (dateAcquired && purchaseValue > 0 && currentValue > 0) {
    const [y, m, d] = dateAcquired.split('-').map(Number);
    const acquired = new Date(y, m - 1, d);
    const years = (today.getTime() - acquired.getTime()) / (365.25 * 86_400_000);
    if (years >= 1 / 12) {
      annualizedPercent = (Math.pow(currentValue / purchaseValue, 1 / years) - 1) * 100;
    }
  }

  return { total, totalPercent, annualizedPercent };
}

/**
 * Merge an asset's daily balances with its linked loan's balances into an
 * equity series (asset value minus the amount still owed). Balances are
 * forward-filled across the union of dates; the loan defaults to zero before
 * its first point (no debt yet), and dates before the asset's first point are
 * omitted (nothing to value).
 */
export function buildEquitySeries(
  assetPoints: DailyBalancePoint[],
  loanPoints: DailyBalancePoint[],
): DailyBalancePoint[] {
  const assetByDate = new Map(assetPoints.map((p) => [p.date, p.balance]));
  const loanByDate = new Map(loanPoints.map((p) => [p.date, p.balance]));
  const dates = Array.from(new Set([...assetByDate.keys(), ...loanByDate.keys()])).sort();

  const series: DailyBalancePoint[] = [];
  let lastAsset: number | undefined;
  let lastLoan: number | null = 0;
  for (const date of dates) {
    // A null value on either side is unknown, not carried forward and not a
    // zero: the equity line breaks there rather than reusing the last figure --
    // or, for the loan, subtracting no debt (Math.abs(null) === 0) and inflating
    // equity -- as if it still applied.
    if (assetByDate.has(date)) lastAsset = assetByDate.get(date) ?? undefined;
    if (loanByDate.has(date)) lastLoan = loanByDate.get(date) ?? null;
    if (lastAsset === undefined || lastLoan === null) continue;
    series.push({ date, balance: Math.round((lastAsset - Math.abs(lastLoan)) * 100) / 100 });
  }
  return series;
}

/** What is still owed on a loan balance: a loan in credit owes nothing. */
export const amountOwed = (balance: number): number => Math.max(0, -balance);

/**
 * Several loans' daily balances (all in one currency) as one debt series,
 * negative like a loan balance. Each loan is forward-filled and owes nothing
 * before its first point; a date where any loan is unknown is unknown.
 */
export function sumLoanSeries(loans: DailyBalancePoint[][]): DailyBalancePoint[] {
  const byDate = loans.map((points) => new Map(points.map((p) => [p.date, p.balance])));
  const dates = Array.from(new Set(loans.flatMap((points) => points.map((p) => p.date)))).sort();
  const last: Array<number | null> = loans.map(() => 0);

  return dates.map((date) => {
    byDate.forEach((points, i) => {
      if (points.has(date)) last[i] = points.get(date) ?? null;
    });
    const known = last.filter((v): v is number => v !== null);
    return {
      date,
      balance: known.length === last.length ? -sumMoney(known.map(amountOwed)) : null,
    } as DailyBalancePoint;
  });
}

/** The account types that can be secured on a property (the server's list). */
export const SECURABLE_ACCOUNT_TYPES: ReadonlySet<string> = new Set([
  'LOAN',
  'MORTGAGE',
  'LINE_OF_CREDIT',
]);

export const isSecurableAccountType = (type: string | undefined): boolean =>
  type !== undefined && SECURABLE_ACCOUNT_TYPES.has(type);
