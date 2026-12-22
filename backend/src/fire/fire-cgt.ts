import { FireCapitalGainsInputs } from "./fire-types";

/**
 * Capital gains on investments outside super (docs/specs/fire-projection.md,
 * section 4b). Gains accrued before 1 July 2027 keep the 50% discount;
 * gains accrued from that date are taxed on what is left after the cost base
 * is indexed for inflation, with a minimum tax on them. In today's dollars an
 * indexed cost base is simply constant, while an unindexed figure (the
 * original cost, a frozen earlier gain) shrinks with inflation.
 */

/** The calendar year the indexation rules begin in, on 1 July. */
export const CGT_REFORM_YEAR = 2027;

/** The part of a discounted gain that is taxable. */
export const CGT_DISCOUNT_TAXABLE = 0.5;

/** One person's outside-super holdings as capital gains tax sees them. */
export interface GainState {
  /**
   * Before the changeover, what the holdings cost; after it, their market
   * value at 1 July 2027 plus the cost of anything bought since, indexed.
   */
  costBase: number;
  /** Gain accrued before 1 July 2027 and not yet realised, still discounted. */
  earlierGain: number;
}

export interface RealisedGain {
  /** What goes into taxable income: half the earlier gain, all the later. */
  taxable: number;
  /** The part of `taxable` accrued under indexation, which the minimum tax tests. */
  indexed: number;
}

/** The share of a year that falls before 1 July 2027. */
export function shareBeforeReform(year: number): number {
  if (year < CGT_REFORM_YEAR) return 1;
  return year === CGT_REFORM_YEAR ? 0.5 : 0;
}

/** Holdings worth `value`, `gainShare` of which is unrealised gain. */
export function openingGainState(value: number, gainShare: number): GainState {
  return { costBase: value * (1 - gainShare), earlierGain: 0 };
}

/**
 * Brings the state to the start of `year`. Until the changeover the cost is
 * not indexed, so it loses a year's inflation; in 2027 the holdings are
 * revalued at their mid-year value and the gain to that date is set aside.
 * `growth` is the year's real growth rate.
 */
export function startGainYear(
  state: GainState,
  year: number,
  isFirstYear: boolean,
  value: number,
  growth: number,
  inflation: number,
): GainState {
  const deflator = isFirstYear ? 1 : 1 + inflation;
  if (year > CGT_REFORM_YEAR) {
    return {
      costBase: state.costBase,
      earlierGain: state.earlierGain / deflator,
    };
  }
  const costBase = state.costBase / deflator;
  if (year < CGT_REFORM_YEAR) return { costBase, earlierGain: 0 };
  const midYearValue = value * (1 + growth / 2);
  const gain = Math.max(0, midYearValue - costBase);
  return { costBase: costBase + gain, earlierGain: gain };
}

/** The gain realised by withdrawing `withdrawn` from holdings worth `value`. */
export function realisedByWithdrawal(
  state: GainState,
  year: number,
  value: number,
  withdrawn: number,
): RealisedGain {
  if (withdrawn <= 0 || value <= 0) return { taxable: 0, indexed: 0 };
  const fraction = Math.min(1, withdrawn / value);
  // In 2027 the base is the mid-year value: nothing has accrued since, and a
  // base above or below the opening value is the year's own movement.
  const current =
    year === CGT_REFORM_YEAR
      ? 0
      : Math.max(0, value - state.costBase) * fraction;
  if (year < CGT_REFORM_YEAR) {
    return { taxable: current * CGT_DISCOUNT_TAXABLE, indexed: 0 };
  }
  // Holdings worth less than their cost since the changeover carry a capital
  // loss, which comes off the earlier gain before its discount.
  const loss = year > CGT_REFORM_YEAR ? Math.max(0, state.costBase - value) : 0;
  const earlier = Math.max(0, state.earlierGain - loss) * fraction;
  return {
    taxable: earlier * CGT_DISCOUNT_TAXABLE + current,
    indexed: current,
  };
}

/** The state left once `fraction` of the holdings has been sold. */
export function afterSelling(state: GainState, fraction: number): GainState {
  const kept = 1 - Math.min(1, Math.max(0, fraction));
  return {
    costBase: state.costBase * kept,
    earlierGain: state.earlierGain * kept,
  };
}

/** The state once `amount` more has been bought (or reinvested). */
export function afterBuying(state: GainState, amount: number): GainState {
  return { ...state, costBase: state.costBase + Math.max(0, amount) };
}

/**
 * The extra tax that brings the tax on gains accrued from 1 July 2027 up to
 * the minimum rate: that rate on the gain, less the income tax (without the
 * Medicare levy) the gain itself added. Someone paid an income-support
 * pension in the year, such as the Age Pension, is exempt.
 */
export function minimumGainsTax(
  indexedGain: number,
  taxOnGain: number,
  exempt: boolean,
  rules: FireCapitalGainsInputs,
): number {
  if (exempt || indexedGain <= 0) return 0;
  return Math.max(0, indexedGain * rules.minimumTaxRate - taxOnGain);
}
