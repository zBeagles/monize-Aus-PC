import { roundMoney, sumMoney } from "../common/round.util";

/**
 * One person's net capital gain for a year (docs/specs/capital-gains-tax.md
 * CGT-3, CGT-4 and section 5), under the rules in force until 30 June 2027.
 */

export const CGT_DISCOUNT = 0.5;

/** The first whole year of the 50% discount. */
export const FIRST_CGT_YEAR = 2001;

/** The last year of these rules: indexation replaces them on 1 July 2027. */
export const LAST_CGT_YEAR = 2027;

/** Gains and losses before any loss is applied. All are positive or zero. */
export interface CgtAmounts {
  /** Gains with no discount. */
  otherGains: number;
  /** Gains the discount applies to, before it. */
  discountGains: number;
  losses: number;
}

export interface CgtYearResult extends CgtAmounts {
  lossesBroughtForward: number;
  /** Losses set against the year's gains, this year's and earlier ones'. */
  lossesApplied: number;
  discount: number;
  netCapitalGain: number;
  lossesCarriedForward: number;
}

const cents = (value: number): number => roundMoney(value, 2);

/** Signed gains sorted into the three amounts. */
export function cgtAmounts(
  gains: readonly { gain: number; discountable: boolean }[],
): CgtAmounts {
  const total = (
    pick: (g: { gain: number; discountable: boolean }) => boolean,
  ) =>
    sumMoney(
      gains.filter(pick).map((g) => Math.abs(g.gain)),
      2,
    );
  return {
    otherGains: total((g) => g.gain > 0 && !g.discountable),
    discountGains: total((g) => g.gain > 0 && g.discountable),
    losses: total((g) => g.gain < 0),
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
): CgtYearResult {
  const available = cents(amounts.losses + lossesBroughtForward);
  const offOther = Math.min(available, amounts.otherGains);
  const offDiscount = Math.min(
    cents(available - offOther),
    amounts.discountGains,
  );
  const discounted = cents(amounts.discountGains - offDiscount);
  const discount = cents(discounted * CGT_DISCOUNT);
  return {
    ...amounts,
    lossesBroughtForward,
    lossesApplied: cents(offOther + offDiscount),
    discount,
    netCapitalGain: sumMoney(
      [amounts.otherGains, -offOther, discounted, -discount],
      2,
    ),
    lossesCarriedForward: cents(available - offOther - offDiscount),
  };
}
