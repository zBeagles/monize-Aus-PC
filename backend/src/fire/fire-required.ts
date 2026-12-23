/**
 * The smallest sum that pays for a run of years when the Age Pension depends
 * on the sum itself (docs/specs/fire-projection.md, section 3).
 */

export interface RequiredYear {
  /** What the year costs after every income except the Age Pension. */
  need: number;
  /** The Age Pension paid to a household holding `held` as the year opens. */
  pensionOn: (held: number) => number;
}

/** The search stops this close: a thousandth of a cent. */
const SETTLED = 0.00001;
/** More than enough halvings to get there from a trillion dollars. */
const HALVINGS = 60;

/**
 * The least that must be held as the first of `years` opens for every one of
 * them to be paid for, growing at `rate`. Worked from the last year back:
 * each year must open with enough to pay its own need and still leave what
 * the next one must open with. A year that needs nothing carries nothing
 * back, because a later surplus cannot pay for an earlier year.
 *
 * Holding a dollar more must never leave less at the year's end, which is so
 * while the pension lost on it (7.8 cents, or 1.9 of deemed income) is less
 * than the dollar and its growth.
 */
export function smallestSumThatLasts(
  years: readonly RequiredYear[],
  rate: number,
): number {
  let next = 0;
  for (let i = years.length - 1; i >= 0; i--) {
    const { need, pensionOn } = years[i];
    const target = need + next;
    // Enough with no pension at all, so never too little.
    const most = Math.max(0, target / (1 + rate));
    if (most === 0 || pensionOn(most) === 0) {
      next = most;
      continue;
    }
    let low = 0;
    let high = most;
    if (pensionOn(0) >= target) high = 0;
    for (let n = 0; n < HALVINGS && high - low > SETTLED; n++) {
      const middle = (low + high) / 2;
      if (middle * (1 + rate) + pensionOn(middle) >= target) high = middle;
      else low = middle;
    }
    next = high;
  }
  return next;
}
