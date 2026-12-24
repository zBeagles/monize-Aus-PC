import {
  FIAT_MONEY_DECIMALS,
  roundMoney,
  sumMoney,
} from "../common/round.util";

/** One non-void row of a balance-tracked investment inside the year. */
export interface SuperBalanceRow {
  date: string;
  amount: number;
  /** In the account's earnings category. */
  isEarnings: boolean;
  /** In the owner's super fees category: a cost of the return, not a flow. */
  isFee: boolean;
}

/** What stopped, or qualifies, a unit-tracked investment's market value. */
export interface SuperValuationNote {
  missingPrice: boolean;
  missingRatePairs: string[];
  /** A price or rate struck on another day than the date valued. */
  approximate: boolean;
}

/** An investment's year (docs/specs/superannuation.md 5d). */
export interface SuperInvestmentYear {
  /** `null` only when a unit-tracked investment cannot be valued. */
  opening: number | null;
  /** `null` while no statement has recorded any for the year. */
  earnings: number | null;
  closing: number | null;
  /** Present on a unit-tracked investment only. */
  valuation?: SuperValuationNote;
  lastStatementDate: string | null;
  /** Modified Dietz estimate, after fees; `null` with no earnings or no base. */
  returnPercent: number | null;
}

const MS_PER_DAY = 86_400_000;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);
}

export function superInvestmentYear(
  startDate: string,
  opening: number,
  rows: readonly SuperBalanceRow[],
): SuperInvestmentYear {
  const closing = sumMoney(
    [opening, ...rows.map((r) => r.amount)],
    FIAT_MONEY_DECIMALS,
  );
  const earningsRows = rows.filter((r) => r.isEarnings);
  const base = { opening: roundMoney(opening, FIAT_MONEY_DECIMALS), closing };
  if (earningsRows.length === 0) {
    return {
      ...base,
      earnings: null,
      lastStatementDate: null,
      returnPercent: null,
    };
  }
  const earnings = sumMoney(
    earningsRows.map((r) => r.amount),
    FIAT_MONEY_DECIMALS,
  );
  const lastStatementDate = earningsRows
    .map((r) => r.date)
    .reduce((a, b) => (a > b ? a : b));
  // Money that arrived after the last statement earned nothing it reports.
  const days = daysBetween(startDate, lastStatementDate) + 1;
  const weighted = rows
    .filter((r) => !r.isEarnings && !r.isFee && r.date <= lastStatementDate)
    .reduce(
      (total, r) =>
        total + (r.amount * daysBetween(r.date, lastStatementDate)) / days,
      0,
    );
  const capital = opening + weighted;
  // Fees are negative rows, so what the fund earned after them is the sum.
  const afterFees = sumMoney(
    [
      earnings,
      ...rows
        .filter((r) => r.isFee && r.date <= lastStatementDate)
        .map((r) => r.amount),
    ],
    FIAT_MONEY_DECIMALS,
  );
  return {
    ...base,
    earnings,
    lastStatementDate,
    returnPercent:
      capital > 0 ? Math.round((afterFees / capital) * 10_000) / 100 : null,
  };
}
