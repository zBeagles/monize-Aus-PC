/**
 * The rules from 1 July 2027 (docs/specs/capital-gains-tax.md section 7): a
 * cost base indexed by the CPI of calendar quarters.
 */

export const CGT_REFORM_DATE = "2027-07-01";

/** The day whose market value splits a gain between the two sets of rules. */
export const CGT_REFORM_VALUE_DATE = "2027-06-30";

/** The first financial year of the new rules. */
export const FIRST_REFORM_YEAR = 2028;

/**
 * ABS All Groups CPI index numbers, keyed `YYYY-Qn`. Add each quarter from
 * September 2027 as it is published; until then the owner types it.
 */
export const CPI_INDEX: Readonly<Record<string, number>> = {};

export const CPI_QUARTER_PATTERN = /^20\d{2}-Q[1-4]$/;

/** The calendar quarter a `YYYY-MM-DD` date falls in. */
export function cpiQuarterOf(date: string): string {
  return `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
}

/**
 * The index number of the quarter of sale over that of the quarter the cost
 * was incurred, to three places (ITAA 1997 s 960-275), never below 1. Null
 * when either number is not held.
 */
export function indexationFactor(
  incurredOn: string,
  soldOn: string,
  cpiOf: (quarter: string) => number | null,
): number | null {
  const from = cpiQuarterOf(incurredOn);
  const to = cpiQuarterOf(soldOn);
  if (from === to) return 1;
  const start = cpiOf(from);
  const end = cpiOf(to);
  if (start === null || end === null) return null;
  return Math.max(1, Math.round((end / start) * 1000 + 1e-9) / 1000);
}
