import {
  applyActionToQuantity,
  baseInvestmentAction,
  HELD_QUANTITY_THRESHOLD,
  orderTransferOutBeforeIn,
} from "../securities/investment-replay.util";
import { InvestmentAction } from "../securities/entities/investment-transaction.entity";
import { financialYearOf } from "../common/financial-year.util";

export interface HoldingRow {
  accountId: string;
  securityId: string;
  action: InvestmentAction;
  quantity: number | string | null;
  transactionDate: string;
  createdAt: Date;
}

export interface HoldingPair {
  accountId: string;
  securityId: string;
  /** The financial years the account needs a statement for the security. */
  financialYears: number[];
}

/**
 * For each account and security, the financial years that ended with units
 * held there, plus the years a sale took the holding to nothing. Units that
 * left by a transfer or a removal do not count: the statement follows them.
 * `rows` are the non-VOID ledger in replay order.
 */
export function holdingYears(
  rows: readonly HoldingRow[],
  startMonth: number,
  through?: number,
): HoldingPair[] {
  const byPair = new Map<string, HoldingRow[]>();
  for (const row of rows) {
    const key = `${row.accountId}:${row.securityId}`;
    const list = byPair.get(key);
    if (list) list.push(row);
    else byPair.set(key, [row]);
  }

  return [...byPair.values()].flatMap((list) => {
    const ordered = orderTransferOutBeforeIn(list);
    const yearOf = (row: HoldingRow) =>
      financialYearOf(row.transactionDate, startMonth);
    const last = Math.max(through ?? 0, yearOf(ordered[ordered.length - 1]));
    const years: number[] = [];
    let quantity = 0;
    let next = 0;
    for (let year = yearOf(ordered[0]); year <= last; year++) {
      // Judged at the end of each day: same-day rows have no reliable order.
      let soldOut = false;
      let soldToday = false;
      for (; next < ordered.length && yearOf(ordered[next]) === year; next++) {
        const row = ordered[next];
        quantity = applyActionToQuantity(
          quantity,
          row.action,
          Number(row.quantity ?? 0),
        );
        soldToday ||=
          baseInvestmentAction(row.action) === InvestmentAction.SELL;
        if (ordered[next + 1]?.transactionDate !== row.transactionDate) {
          soldOut ||= soldToday && quantity < HELD_QUANTITY_THRESHOLD;
          soldToday = false;
        }
      }
      if (quantity >= HELD_QUANTITY_THRESHOLD || soldOut) years.push(year);
    }
    const { accountId, securityId } = ordered[0];
    return years.length
      ? [{ accountId, securityId, financialYears: years }]
      : [];
  });
}
