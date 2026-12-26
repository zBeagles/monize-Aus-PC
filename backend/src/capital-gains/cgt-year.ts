import { roundMoney, sumMoney } from "../common/round.util";
import { FIRST_REFORM_YEAR } from "./cgt-indexation";

/**
 * One person's net capital gain for a year (docs/specs/capital-gains-tax.md
 * CGT-3, CGT-4, sections 5 and 7).
 */

export const CGT_DISCOUNT = 0.5;

/** The first whole year of the 50% discount. */
export const FIRST_CGT_YEAR = 2001;

/** The latest year a figure can be stated for. */
export const LAST_CGT_YEAR = 2100;

/** Gains and losses before any loss is applied. All are positive or zero. */
export interface CgtAmounts {
  /** Gains with no discount. */
  otherGains: number;
  /** Gains the discount applies to, before it. */
  discountGains: number;
  losses: number;
  /**
   * Of `otherGains`, those that accrued up to 30 June 2027 on units sold
   * after it. Losses come off them first.
   */
  deferredOtherGains?: number;
}

export interface CgtYearResult extends CgtAmounts {
  lossesBroughtForward: number;
  /** Losses set against the year's gains, this year's and earlier ones'. */
  lossesApplied: number;
  discount: number;
  netCapitalGain: number;
  lossesCarriedForward: number;
  /** Gains left under the rules from 1 July 2027, which the 30% minimum tests. */
  newRulesGain: number;
}

const cents = (value: number): number => roundMoney(value, 2);

interface SignedGain {
  gain: number;
  discountable: boolean;
  /** Accrued up to 30 June 2027, on a disposal after it. */
  deferred?: boolean;
}

/** Signed gains sorted into the amounts. */
export function cgtAmounts(gains: readonly SignedGain[]): CgtAmounts {
  const total = (pick: (g: SignedGain) => boolean) =>
    sumMoney(
      gains.filter(pick).map((g) => Math.abs(g.gain)),
      2,
    );
  const deferred = total(
    (g) => g.gain > 0 && !g.discountable && g.deferred === true,
  );
  return {
    otherGains: total((g) => g.gain > 0 && !g.discountable),
    discountGains: total((g) => g.gain > 0 && g.discountable),
    losses: total((g) => g.gain < 0),
    ...(deferred > 0 ? { deferredOtherGains: deferred } : {}),
  };
}

/**
 * A tax statement's gains before the fund's halving: `total` is 18H and `net`
 * 18A. Two that do not fit are taken as the statement states the net.
 */
export function statementGains(
  total: number,
  net: number,
): Pick<CgtAmounts, "otherGains" | "discountGains"> {
  const discountGains = cents(2 * (total - net));
  if (total <= 0 || discountGains < 0 || discountGains > cents(total)) {
    return { otherGains: Math.max(0, cents(net)), discountGains: 0 };
  }
  return { otherGains: cents(total - discountGains), discountGains };
}

export function netCapitalGain(
  amounts: CgtAmounts,
  lossesBroughtForward: number,
  financialYear = FIRST_REFORM_YEAR - 1,
): CgtYearResult {
  const reform = financialYear >= FIRST_REFORM_YEAR;
  const { deferredOtherGains = 0, ...stated } = amounts;
  let available = cents(amounts.losses + lossesBroughtForward);
  const off = (gain: number): number => {
    const used = Math.min(available, gain);
    available = cents(available - used);
    return used;
  };
  // Until 1 July 2027: gains with no discount first, which gives the lowest
  // tax. After it the law sets the order: the deferred gains, then the rest.
  const offDeferred = reform ? off(deferredOtherGains) : 0;
  const offDiscountFirst = reform ? off(amounts.discountGains) : 0;
  const otherLeft = cents(amounts.otherGains - offDeferred);
  const offOther = off(otherLeft);
  const offDiscount = reform ? offDiscountFirst : off(amounts.discountGains);
  const discounted = cents(amounts.discountGains - offDiscount);
  const discount = cents(discounted * CGT_DISCOUNT);
  const other = cents(otherLeft - offOther);
  const deferredLeft = cents(deferredOtherGains - offDeferred);
  return {
    ...stated,
    lossesBroughtForward,
    lossesApplied: sumMoney([offDeferred, offDiscount, offOther], 2),
    discount,
    netCapitalGain: sumMoney([other, discounted, -discount], 2),
    lossesCarriedForward: available,
    newRulesGain: reform ? Math.max(0, cents(other - deferredLeft)) : 0,
  };
}
