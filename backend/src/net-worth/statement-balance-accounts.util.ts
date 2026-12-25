/**
 * The super investments that are tracked by the balance their fund states.
 *
 * Such an investment has no securities: its whole value is the ledger balance
 * of its cash account, and what it earned is the rows in that account's
 * earnings category (`docs/specs/superannuation.md` 5c). To the investment
 * valuation that account looks like idle cash, which INV-PORTRESULT-002 keeps
 * out of every return. It is not idle cash, so the invested part counts it:
 * the balance is in `IV`, the earnings and fee rows are result, and every other row is
 * capital moving in or out (`docs/specs/superannuation.md` 5f).
 *
 * This file is the one place that says WHICH accounts those are and what
 * crossed their edge.
 */
import { returnedRows } from "../common/db/query-result";
import { accountHoldsNoTradesSql } from "../common/investment-filter.util";
import { LEDGER_MOVEMENT_PREDICATE } from "../common/ledger-balance.sql";
import { MONEY_SCALE, sumMoney } from "../common/round.util";
import { InvestmentAction } from "../securities/entities/investment-transaction.entity";
import { SUPER_FEES_CATEGORY_SQL } from "../superannuation/super-balance.queries";

/** An `afterDate` every recorded day is after. */
const BEFORE_ANY_ROW = "0001-01-01";

/** Runs one parameterized statement through the caller's scoped door. */
export type StatementBalanceQuery = (
  sql: string,
  params: unknown[],
) => Promise<unknown>;

/**
 * The balance-tracked accounts among the scope, as a CTE body: `$1` is the
 * user, `$2` the scope's account ids. An account that also holds trades is
 * valued from them, so its cash is cash.
 */
export const STATEMENT_ACCOUNTS_SQL = `
  SELECT acc.id, a.name, acc.currency_code, acc.asset_category_id,
         ${SUPER_FEES_CATEGORY_SQL} AS fees_category_id,
         COALESCE(acc.opening_balance, 0) AS opening_balance,
         (SELECT MIN(t.transaction_date) FROM transactions t
           WHERE t.account_id = acc.id AND ${LEDGER_MOVEMENT_PREDICATE}) AS first_date
    FROM superannuation_funds f
    JOIN accounts a ON a.id = f.account_id
    JOIN accounts acc ON acc.id = COALESCE(a.linked_account_id, a.id)
    LEFT JOIN superannuation_settings st ON st.user_id = f.user_id
   WHERE f.user_id = $1
     AND f.tracking_method = 'balance'
     AND acc.id = ANY($2::UUID[])
     AND ${accountHoldsNoTradesSql("a")}`;

export interface StatementBalanceAccount {
  /** The account holding the balance: the cash half of a pair, or itself. */
  accountId: string;
  name: string;
  currency: string;
  /**
   * The first recorded day. The balance is invested from here on; before it
   * the account's opening balance is a figure with no date, not a holding.
   * `null` when nothing is recorded, and then it is never counted.
   */
  firstDate: string | null;
  /** The newest earnings row on or before the end asked for. */
  lastStatementDate: string | null;
}

/** The balance-tracked accounts in the scope, by name. */
export async function loadStatementBalanceAccounts(
  query: StatementBalanceQuery,
  options: { userId: string; accountIds: string[]; throughDate: string },
): Promise<StatementBalanceAccount[]> {
  if (options.accountIds.length === 0) return [];
  const rows = returnedRows<{
    id: string;
    name: string;
    currency_code: string;
    first_date: string | null;
    last_statement: string | null;
  }>(
    await query(
      `WITH sb AS (${STATEMENT_ACCOUNTS_SQL})
       SELECT sb.id, sb.name, sb.currency_code,
              TO_CHAR(sb.first_date, 'YYYY-MM-DD') AS first_date,
              TO_CHAR((SELECT MAX(t.transaction_date) FROM transactions t
                        WHERE t.account_id = sb.id
                          AND t.category_id = sb.asset_category_id
                          AND t.transaction_date <= $3
                          AND ${LEDGER_MOVEMENT_PREDICATE}), 'YYYY-MM-DD') AS last_statement
         FROM sb
        ORDER BY sb.name, sb.id`,
      [options.userId, options.accountIds, options.throughDate],
    ),
  );
  return rows.map((row) => ({
    accountId: row.id,
    name: row.name,
    currency: row.currency_code,
    firstDate: row.first_date,
    lastStatementDate: row.last_statement,
  }));
}

/** Whether the account's balance counts as invested at the close of `date`. */
export function investedAsOf(
  account: Pick<StatementBalanceAccount, "firstDate">,
  date: string,
): boolean {
  return account.firstDate !== null && account.firstDate <= date;
}

/** One day's money across one balance-tracked account's edge. */
export interface StatementFlowRow {
  date: string;
  currency: string;
  /** BUY for money in and SELL for money out: the kinds the fold knows. */
  action: InvestmentAction.BUY | InvestmentAction.SELL;
  accountId: string;
  total: number;
}

/**
 * Everything but earnings and fees that moved each balance-tracked account in
 * `(afterDate, throughDate]`, money in and money out kept apart. The opening
 * balance enters on the first recorded day, the day the balance starts to
 * count (`investedAsOf`), so it is capital and never a gain.
 */
export async function loadStatementFlowRows(
  query: StatementBalanceQuery,
  options: {
    userId: string;
    accountIds: string[];
    afterDate: string;
    throughDate: string;
  },
): Promise<StatementFlowRow[]> {
  if (options.accountIds.length === 0) return [];
  const rows = returnedRows<{
    date: string;
    currency_code: string;
    id: string;
    money_in: string;
    money_out: string;
  }>(
    await query(
      `WITH sb AS (${STATEMENT_ACCOUNTS_SQL}),
            flows AS (
              SELECT sb.id, sb.currency_code, t.transaction_date AS d, t.amount
                FROM sb
                JOIN transactions t ON t.account_id = sb.id
                 AND ${LEDGER_MOVEMENT_PREDICATE}
               WHERE t.category_id IS NULL
                  OR (t.category_id IS DISTINCT FROM sb.asset_category_id
                      AND t.category_id IS DISTINCT FROM sb.fees_category_id)
              UNION ALL
              SELECT sb.id, sb.currency_code, sb.first_date, sb.opening_balance
                FROM sb
               WHERE sb.first_date IS NOT NULL AND sb.opening_balance <> 0
            )
       SELECT id, currency_code, TO_CHAR(d, 'YYYY-MM-DD') AS date,
              COALESCE(SUM(amount) FILTER (WHERE amount > 0), 0)::text AS money_in,
              COALESCE(-SUM(amount) FILTER (WHERE amount < 0), 0)::text AS money_out
         FROM flows
        WHERE d > $3 AND d <= $4
        GROUP BY id, currency_code, d
        ORDER BY d, id`,
      [
        options.userId,
        options.accountIds,
        options.afterDate,
        options.throughDate,
      ],
    ),
  );
  return rows.flatMap((row) => {
    const base = {
      date: row.date,
      currency: row.currency_code,
      accountId: row.id,
    };
    const moneyIn = Number(row.money_in);
    const moneyOut = Number(row.money_out);
    return [
      ...(moneyIn > 0
        ? [{ ...base, action: InvestmentAction.BUY as const, total: moneyIn }]
        : []),
      ...(moneyOut > 0
        ? [{ ...base, action: InvestmentAction.SELL as const, total: moneyOut }]
        : []),
    ];
  });
}

/**
 * The money put into each balance-tracked account up to `throughDate`, less
 * what was taken out, by account id: its cost. The rest of its balance is what
 * it earned after fees (`docs/specs/superannuation.md` 5f). An account with
 * nothing recorded yet has no entry: its balance is still cash.
 */
export async function loadStatementCapital(
  query: StatementBalanceQuery,
  options: { userId: string; accountIds: string[]; throughDate: string },
): Promise<Map<string, number>> {
  const accounts = (await loadStatementBalanceAccounts(query, options)).filter(
    (account) => investedAsOf(account, options.throughDate),
  );
  const flows = await loadStatementFlowRows(query, {
    ...options,
    accountIds: accounts.map((account) => account.accountId),
    afterDate: BEFORE_ANY_ROW,
  });
  return new Map(
    accounts.map(({ accountId }) => [
      accountId,
      sumMoney(
        flows
          .filter((flow) => flow.accountId === accountId)
          .map((flow) =>
            flow.action === InvestmentAction.BUY ? flow.total : -flow.total,
          ),
        MONEY_SCALE,
      ),
    ]),
  );
}
