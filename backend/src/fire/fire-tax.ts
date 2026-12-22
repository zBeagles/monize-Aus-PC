import {
  FireDivision293Inputs,
  FireInputs,
  FireMedicareSurchargeInputs,
  FirePersonInputs,
  FireReturnMix,
  FireTaxBracket,
} from "./fire-types";

/**
 * Tax and age helpers for the FIRE projection (docs/specs/fire-projection.md).
 * Pure functions over the owner's own brackets and rates; nothing here is a
 * legislated constant except the preservation-age table, which is fixed by
 * law for the birth dates it covers and can be overridden per person.
 */

/** Real rate per the Fisher equation: (1 + nominal) / (1 + inflation) - 1. */
export function realRate(nominal: number, inflation: number): number {
  return (1 + nominal) / (1 + inflation) - 1;
}

/**
 * A year's earnings before inflation is taken off, per dollar held, in
 * today's dollars. Tax falls on these, not on what is left after inflation.
 */
export function nominalInTodaysDollars(
  real: number,
  inflation: number,
): number {
  return ((1 + real) * (1 + inflation) - 1) / (1 + inflation);
}

/** The brackets in ascending threshold order, without mutating the input. */
function sortedBrackets(brackets: FireTaxBracket[]): FireTaxBracket[] {
  return [...brackets].sort((a, b) => a.threshold - b.threshold);
}

/**
 * Tax on `taxable`: each bracket's rate on the slice above its threshold up to
 * the next one, plus the Medicare levy on the whole income once any tax is
 * payable (the levy's low-income phase-in is not modelled).
 */
export function incomeTax(
  taxable: number,
  brackets: FireTaxBracket[],
  medicareLevyRate: number,
): number {
  if (taxable <= 0) return 0;
  const ordered = sortedBrackets(brackets);
  let tax = 0;
  for (const [index, bracket] of ordered.entries()) {
    const next = ordered[index + 1];
    const top = next ? Math.min(taxable, next.threshold) : taxable;
    if (top > bracket.threshold) {
      tax += (top - bracket.threshold) * bracket.rate;
    }
  }
  return tax > 0 ? tax + taxable * medicareLevyRate : 0;
}

/**
 * The Medicare levy surcharge rate for `surchargeIncome`: the rate of the
 * highest tier whose threshold the income passes, or 0 when it does not apply.
 */
export function medicareSurchargeRate(
  surchargeIncome: number,
  surcharge: FireMedicareSurchargeInputs | undefined,
): number {
  if (!surcharge || !surcharge.applies) return 0;
  let rate = 0;
  for (const tier of sortedBrackets(surcharge.tiers)) {
    if (surchargeIncome > tier.threshold) rate = tier.rate;
  }
  return rate;
}

/**
 * Division 293 tax: `rate` on the lesser of the concessional contributions
 * and the amount by which income plus those contributions passes the
 * threshold.
 */
export function division293Tax(
  income: number,
  concessional: number,
  div293: FireDivision293Inputs | undefined,
): number {
  if (!div293 || concessional <= 0) return 0;
  const excess = income + concessional - div293.threshold;
  if (excess <= 0) return 0;
  return Math.min(concessional, excess) * div293.rate;
}

/**
 * The franking credits on one dollar of portfolio return: the franked share
 * grossed up at the company rate, less the cash dividend. They count in
 * taxable income (`taxableShare`) and come off the tax, refundable.
 */
export function frankingCreditShare(
  mix: FireReturnMix,
  frankingCreditRate: number,
): number {
  return (mix.frankedDividends * frankingCreditRate) / (1 - frankingCreditRate);
}

/**
 * The share of a year's return that is taxable income: franked dividends
 * grossed up by their credits, unfranked income, half of discounted gains
 * and all other realised gains. Unrealised growth is not income.
 */
export function taxableShare(
  mix: FireReturnMix,
  frankingCreditRate: number,
): number {
  return (
    mix.frankedDividends / (1 - frankingCreditRate) +
    mix.unfrankedIncome +
    mix.discountedGains * 0.5 +
    mix.undiscountedGains
  );
}

/**
 * Concessional contributions tax: `rate` on the contributions within the cap.
 * The projection never contributes above the cap, so excess contributions tax
 * does not arise.
 */
export function contributionsTax(
  concessional: number,
  inputs: Pick<FireInputs, "contributionsTaxRate">,
): number {
  return concessional * inputs.contributionsTaxRate;
}

export function birthYear(person: FirePersonInputs): number {
  return Number(person.birthDate.slice(0, 4));
}

/**
 * Preservation age by date of birth (SIS Regulations 1994, reg 6.01):
 * 55 before 1 July 1960, rising one year per year of birth to 60 for anyone
 * born after 30 June 1964.
 */
export function preservationAgeFor(birthDate: string): number {
  const steps: Array<[string, number]> = [
    ["1960-07-01", 55],
    ["1961-07-01", 56],
    ["1962-07-01", 57],
    ["1963-07-01", 58],
    ["1964-07-01", 59],
  ];
  for (const [before, age] of steps) {
    if (birthDate < before) return age;
  }
  return 60;
}

export function preservationAgeOf(person: FirePersonInputs): number {
  return person.preservationAgeOverride ?? preservationAgeFor(person.birthDate);
}

/** Index of the oldest person: the household reaches super through them. */
export function oldestIndex(people: FirePersonInputs[]): number {
  let oldest = 0;
  for (const [index, person] of people.entries()) {
    if (person.birthDate < people[oldest].birthDate) oldest = index;
  }
  return oldest;
}

/**
 * Annual repayment on an amortising loan: the PMT of `balance` over `years`
 * at `rate`, end of period.
 */
export function annualRepayment(
  balance: number,
  rate: number,
  years: number,
): number {
  if (balance <= 0 || years <= 0) return 0;
  if (rate === 0) return balance / years;
  return (balance * rate) / (1 - Math.pow(1 + rate, -years));
}
