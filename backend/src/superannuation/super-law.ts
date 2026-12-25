import { roundMoney } from "../common/round.util";

/**
 * The legislated super figures the app works with
 * (docs/specs/super-carry-forward-and-division-293.md section 1). A financial
 * year is named by the year it ends in. Add each new year's cap here.
 */
const CONCESSIONAL_CAPS: Readonly<Record<number, number>> = {
  2018: 25_000,
  2019: 25_000,
  2020: 25_000,
  2021: 25_000,
  2022: 27_500,
  2023: 27_500,
  2024: 27_500,
  2025: 30_000,
  2026: 30_000,
  2027: 32_500,
};

/** Unused concessional cap counts from this year. */
export const FIRST_UNUSED_YEAR = 2019;
/** The first year an unused amount may be used. */
export const FIRST_CARRY_YEAR = 2020;
/** How many earlier years' unused amounts a year may draw on. */
export const CARRY_YEARS = 5;
/** Carry-forward needs a total super balance under this on the prior 30 June. */
export const CARRY_BALANCE_LIMIT = 500_000;

const DIVISION_293_FIRST_YEAR = 2018;
const DIVISION_293_THRESHOLD = 250_000;
const DIVISION_293_RATE = 0.15;

/**
 * A year's concessional cap. A year before the current one uses the law's
 * figure; the current and later years use the owner's setting.
 */
export function concessionalCapFor(
  financialYear: number,
  currentYear: number,
  settingsCap: number,
): number {
  if (financialYear >= currentYear) return settingsCap;
  return CONCESSIONAL_CAPS[financialYear] ?? settingsCap;
}

/**
 * Division 293 tax: 15% of the lesser of the contributions and the amount by
 * which income plus contributions passes the threshold. `null` for a year
 * the threshold is not held for.
 */
export function division293Tax(
  financialYear: number,
  income: number,
  contributions: number,
): number | null {
  if (financialYear < DIVISION_293_FIRST_YEAR) return null;
  const over = Math.max(0, income + contributions - DIVISION_293_THRESHOLD);
  return roundMoney(
    Math.min(Math.max(0, contributions), over) * DIVISION_293_RATE,
    2,
  );
}
