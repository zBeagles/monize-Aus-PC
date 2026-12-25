import { roundMoney, sumMoney } from "../common/round.util";
import {
  CARRY_BALANCE_LIMIT,
  CARRY_YEARS,
  FIRST_CARRY_YEAR,
  FIRST_UNUSED_YEAR,
} from "./super-law";

/**
 * One person's unused concessional cap
 * (docs/specs/super-carry-forward-and-division-293.md section 2). Pure.
 */

export interface CarryYearInput {
  financialYear: number;
  cap: number;
  /** The recorded contributions; `null` when the records cannot say. */
  concessional: number | null;
  /** The year's contributions the owner typed; they replace the records. */
  stated: number | null;
  /** Total super balance on the 30 June before the year; `null` if not given. */
  balance: number | null;
}

export interface CarryYearUnused {
  financialYear: number;
  /** `null` when unknown. */
  unused: number | null;
  /** The contributions the owner typed for the year, if any. */
  stated: number | null;
}

export interface CarryForwardResult {
  /** Whether the balance test is met; `null` when no balance is given. */
  eligible: boolean | null;
  /** The earlier years the selected year may draw on, oldest first. */
  years: CarryYearUnused[];
  /** Their total; `null` while any is unknown. */
  carried: number | null;
  knownCarried: number;
  /** The year's cap with what may be used; `null` when that is unknown. */
  availableCap: number | null;
  /** Recent years over their cap whose balance is needed to place the excess. */
  balanceNeeded: number[];
}

const under = (balance: number | null): boolean | null =>
  balance === null ? null : balance < CARRY_BALANCE_LIMIT;

/** Take a year's excess from the earlier years, oldest first. */
function draw(
  buckets: CarryYearUnused[],
  excess: number,
  eligible: boolean | null,
): void {
  let left = excess;
  // Once one bucket's share is unknown, so is what reaches the newer ones.
  let uncertain = eligible === null;
  for (const bucket of buckets) {
    if (bucket.unused === null) {
      uncertain = true;
    } else if (uncertain) {
      if (bucket.unused > 0) bucket.unused = null;
    } else {
      const taken = Math.min(bucket.unused, left);
      bucket.unused = roundMoney(bucket.unused - taken, 2);
      left = roundMoney(left - taken, 2);
      if (left <= 0) return;
    }
  }
}

/**
 * `history` is every year from {@link FIRST_UNUSED_YEAR} to the year before
 * `financialYear`, oldest first.
 */
export function carryForward(
  financialYear: number,
  history: readonly CarryYearInput[],
  cap: number,
  balance: number | null,
): CarryForwardResult {
  const all: CarryYearUnused[] = [];
  const within = (year: number) =>
    all.filter((b) => b.financialYear >= year - CARRY_YEARS);
  const balanceNeeded: number[] = [];
  for (const year of history) {
    const concessional = year.stated ?? year.concessional;
    if (
      year.financialYear >= FIRST_CARRY_YEAR &&
      concessional !== null &&
      concessional > year.cap &&
      under(year.balance) !== false
    ) {
      if (under(year.balance) === null) {
        balanceNeeded.push(year.financialYear);
      }
      draw(
        within(year.financialYear),
        roundMoney(concessional - year.cap, 2),
        under(year.balance),
      );
    }
    all.push({
      financialYear: year.financialYear,
      stated: year.stated,
      unused:
        concessional === null
          ? null
          : Math.max(0, roundMoney(year.cap - concessional, 2)),
    });
  }

  const eligible = under(balance);
  if (financialYear < FIRST_CARRY_YEAR) {
    return {
      eligible,
      years: [],
      carried: 0,
      knownCarried: 0,
      availableCap: cap,
      balanceNeeded: [],
    };
  }
  const years = within(financialYear).filter(
    (b) => b.financialYear >= FIRST_UNUSED_YEAR,
  );
  const knownCarried = sumMoney(
    years.map((b) => b.unused ?? 0),
    2,
  );
  const carried = years.some((b) => b.unused === null) ? null : knownCarried;
  const withCarried = carried === null ? null : sumMoney([cap, carried], 2);
  const availableCap =
    eligible === false
      ? cap
      : eligible === true || carried === 0
        ? withCarried
        : null;
  return {
    eligible,
    years,
    carried,
    knownCarried,
    availableCap,
    balanceNeeded: balanceNeeded.filter(
      (fy) => fy >= financialYear - CARRY_YEARS,
    ),
  };
}
