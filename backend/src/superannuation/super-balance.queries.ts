import { SUPER_CATEGORY_NAMES } from "../categories/default-categories";
import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { LEDGER_MOVEMENT_PREDICATE } from "../common/ledger-balance.sql";
import { tr } from "../i18n/translate";
import {
  SuperBalanceRow,
  superInvestmentYear,
  SuperInvestmentYear,
} from "./super-earnings";

/**
 * The account a balance-tracked investment's money sits in: the cash half of
 * a pair, or the standalone account itself. `$a` is the keyed account.
 */
export const BALANCE_ACCOUNT_SQL = "COALESCE(a.linked_account_id, a.id)";

/**
 * The category that marks a fund's fees: the saved choice, or before the first
 * save the default category the settings propose (`readSettings`). `st` is the
 * outer-joined `superannuation_settings` row and `f` the fund.
 */
export const SUPER_FEES_CATEGORY_SQL = `
  CASE WHEN st.user_id IS NOT NULL THEN st.fees_category_id
       ELSE (SELECT c.id FROM categories c
              WHERE c.user_id = f.user_id AND c.parent_id IS NULL
                AND c.name = '${SUPER_CATEGORY_NAMES.fees}'
              ORDER BY c.id LIMIT 1) END`;

/** A stated balance cannot stand for an investment that holds securities. */
/** The income category a fund's investment earnings are filed under. */
export const SUPER_EARNINGS_CATEGORY = SUPER_CATEGORY_NAMES.earnings;

export async function assertNoInvestmentTransactions(
  m: EntityManager,
  userId: string,
  fundAccountId: string,
): Promise<void> {
  // includes VOID: a voided trade still says the account was used for units.
  const rows: unknown[] = await m.query(
    `SELECT 1 FROM investment_transactions it
       JOIN accounts a ON a.id = $2 AND a.user_id = $1
      WHERE it.user_id = $1
        AND it.account_id IN (a.id, a.linked_account_id)
      LIMIT 1`,
    [userId, fundAccountId],
  );
  if (rows.length > 0) {
    throw new BadRequestException(
      tr(
        "errors.superannuation.balanceHasUnits",
        "This account has investment transactions, so it is tracked by units. Use a separate investment account for an option that only states a balance.",
      ),
    );
  }
}

/** Each balance-tracked investment's figures for the year, by fund id. */
export async function readSuperBalances(
  m: EntityManager,
  userId: string,
  funds: readonly { id: string }[],
  startDate: string,
  endDate: string,
): Promise<Map<string, SuperInvestmentYear>> {
  if (funds.length === 0) return new Map();
  const ids = funds.map((f) => f.id);
  const openings: { fund_id: string; opening: string }[] = await m.query(
    `SELECT f.id AS fund_id,
            (COALESCE(acc.opening_balance, 0) + COALESCE(SUM(t.amount), 0))::text AS opening
       FROM superannuation_funds f
       JOIN accounts a ON a.id = f.account_id
       JOIN accounts acc ON acc.id = ${BALANCE_ACCOUNT_SQL}
       LEFT JOIN transactions t ON t.account_id = acc.id
        AND ${LEDGER_MOVEMENT_PREDICATE}
        AND t.transaction_date < $3
      WHERE f.user_id = $1 AND f.id = ANY($2::uuid[])
      GROUP BY f.id, acc.opening_balance`,
    [userId, ids, startDate],
  );
  const rows: {
    fund_id: string;
    date: string;
    amount: string;
    is_earnings: boolean | null;
    is_fee: boolean | null;
  }[] = await m.query(
    `SELECT f.id AS fund_id, TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date,
            t.amount::text AS amount,
            (t.category_id = acc.asset_category_id) AS is_earnings,
            (t.category_id = ${SUPER_FEES_CATEGORY_SQL}) AS is_fee
       FROM superannuation_funds f
       LEFT JOIN superannuation_settings st ON st.user_id = f.user_id
       JOIN accounts a ON a.id = f.account_id
       JOIN accounts acc ON acc.id = ${BALANCE_ACCOUNT_SQL}
       JOIN transactions t ON t.account_id = acc.id
        AND ${LEDGER_MOVEMENT_PREDICATE}
        AND t.transaction_date BETWEEN $3 AND $4
      WHERE f.user_id = $1 AND f.id = ANY($2::uuid[])`,
    [userId, ids, startDate, endDate],
  );
  return new Map(
    openings.map((o) => {
      const own: SuperBalanceRow[] = rows
        .filter((r) => r.fund_id === o.fund_id)
        .map((r) => ({
          date: r.date,
          amount: Number(r.amount),
          isEarnings: r.is_earnings === true,
          isFee: r.is_fee === true,
        }));
      return [
        o.fund_id,
        superInvestmentYear(startDate, Number(o.opening), own),
      ];
    }),
  );
}

/**
 * A balance-tracked fund that has no earnings category yet takes the one an
 * import just filed its earnings under, so those rows count as earnings
 * without a statement having been entered first. A category already chosen is
 * never replaced.
 */
export async function adoptImportedEarningsCategory(
  m: EntityManager,
  userId: string,
  cashAccountId: string,
  categoryName: string,
): Promise<void> {
  await m.query(
    `UPDATE accounts acc
        SET asset_category_id = c.id
       FROM categories c
      WHERE acc.id = $1 AND acc.user_id = $2 AND acc.asset_category_id IS NULL
        AND c.user_id = $2 AND c.name = $3 AND c.category_type = 'income'
        AND EXISTS (SELECT 1 FROM transactions filed
                     WHERE filed.account_id = acc.id AND filed.category_id = c.id)
        AND EXISTS (SELECT 1 FROM superannuation_funds f
                      JOIN accounts a ON a.id = f.account_id
                     WHERE f.user_id = $2 AND f.tracking_method = 'balance'
                       AND COALESCE(a.linked_account_id, a.id) = acc.id)`,
    [cashAccountId, userId, categoryName],
  );
}
