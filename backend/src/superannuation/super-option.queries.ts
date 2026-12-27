import { EntityManager } from "typeorm";
import { todayYMD } from "../common/date-utils";
import { LEDGER_MOVEMENT_PREDICATE } from "../common/ledger-balance.sql";
import { moneyDecimalsFor } from "../common/round.util";
import { SUPER_FEES_CATEGORY_SQL } from "./super-balance.queries";
import { SuperOptionLedgerInput } from "./super-option-ledger";

/** A fund's options and ledger, read for a replay (super-fund-options.md). */

export interface SuperOptionFund {
  fundId: string;
  trackingMethod: "units" | "balance";
  /** The account holding the money: the cash half of a pair, or itself. */
  ledgerId: string;
  currencyCode: string;
  decimals: number;
  openingBalance: number;
  earningsCategoryId: string | null;
}

export async function findOptionFund(
  m: EntityManager,
  userId: string,
  accountId: string,
): Promise<SuperOptionFund | null> {
  const rows: {
    fund_id: string;
    tracking_method: "units" | "balance";
    ledger_id: string;
    currency_code: string;
    decimal_places: number | null;
    opening_balance: string;
    asset_category_id: string | null;
  }[] = await m.query(
    `SELECT f.id AS fund_id, f.tracking_method, acc.id AS ledger_id,
            acc.currency_code, c.decimal_places,
            COALESCE(acc.opening_balance, 0)::text AS opening_balance,
            acc.asset_category_id
       FROM superannuation_funds f
       JOIN accounts a ON a.id = f.account_id
       JOIN accounts acc ON acc.id = COALESCE(a.linked_account_id, a.id)
       LEFT JOIN currencies c ON c.code = acc.currency_code
      WHERE f.user_id = $1 AND (a.id = $2 OR a.linked_account_id = $2)`,
    [userId, accountId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    fundId: row.fund_id,
    trackingMethod: row.tracking_method,
    ledgerId: row.ledger_id,
    currencyCode: row.currency_code,
    decimals: moneyDecimalsFor(row.decimal_places),
    openingBalance: Number(row.opening_balance),
    earningsCategoryId: row.asset_category_id,
  };
}

export interface SuperOptionView {
  id: string;
  securityId: string;
  symbol: string;
  name: string;
  position: number;
  kind: "shared" | "value";
}

export async function readOptions(
  m: EntityManager,
  userId: string,
  fundId: string,
): Promise<SuperOptionView[]> {
  const rows: {
    id: string;
    security_id: string;
    symbol: string;
    name: string;
    position: number;
    kind: "shared" | "value";
  }[] = await m.query(
    `SELECT o.id, o.security_id, s.symbol, s.name, o.position, o.kind
       FROM super_fund_options o
       JOIN securities s ON s.id = o.security_id
      WHERE o.user_id = $1 AND o.fund_id = $2
      ORDER BY o.position`,
    [userId, fundId],
  );
  return rows.map((r) => ({
    id: r.id,
    securityId: r.security_id,
    symbol: r.symbol,
    name: r.name,
    position: r.position,
    kind: r.kind,
  }));
}

export interface SuperOptionSplitView {
  effectiveDate: string;
  optionId: string;
  percent: number;
}

export async function readSplits(
  m: EntityManager,
  userId: string,
  fundId: string,
): Promise<SuperOptionSplitView[]> {
  const rows: { date: string; option_id: string; percent: string }[] =
    await m.query(
      `SELECT TO_CHAR(effective_date, 'YYYY-MM-DD') AS date, option_id,
              percent::text
         FROM super_option_splits
        WHERE user_id = $1 AND fund_id = $2
        ORDER BY effective_date, option_id`,
      [userId, fundId],
    );
  return rows.map((r) => ({
    effectiveDate: r.date,
    optionId: r.option_id,
    percent: Number(r.percent),
  }));
}

export interface SuperOptionSwitchView {
  id: string;
  date: string;
  sequence: number;
  fromOptionId: string;
  toOptionId: string;
  amount: number;
}

export async function readSwitches(
  m: EntityManager,
  userId: string,
  fundId: string,
): Promise<SuperOptionSwitchView[]> {
  const rows: {
    id: string;
    date: string;
    sequence: number;
    from_option_id: string;
    to_option_id: string;
    amount: string;
  }[] = await m.query(
    `SELECT id, TO_CHAR(switch_date, 'YYYY-MM-DD') AS date, sequence,
            from_option_id, to_option_id, amount::text
       FROM super_option_switches
      WHERE user_id = $1 AND fund_id = $2
      ORDER BY switch_date, sequence`,
    [userId, fundId],
  );
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    sequence: r.sequence,
    fromOptionId: r.from_option_id,
    toOptionId: r.to_option_id,
    amount: Number(r.amount),
  }));
}

/**
 * The replay's input for one fund, up to today: VOID and future-dated rows
 * count nothing. A fee is classified as in superannuation.md 5f.
 */
export async function readLedgerInput(
  m: EntityManager,
  userId: string,
  fund: SuperOptionFund,
): Promise<SuperOptionLedgerInput> {
  const options = (await readOptions(m, userId, fund.fundId)).filter(
    (o) => o.kind === "shared",
  );
  const splits = await readSplits(m, userId, fund.fundId);
  const switches = await readSwitches(m, userId, fund.fundId);
  const rows: {
    date: string;
    amount: string;
    is_earnings: boolean | null;
    is_fee: boolean | null;
    option_id: string | null;
  }[] = await m.query(
    `SELECT TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date, t.amount::text,
            (t.category_id = $4::uuid) AS is_earnings,
            (t.category_id = ${SUPER_FEES_CATEGORY_SQL}) AS is_fee,
            CASE WHEN t.category_id = $4::uuid THEN r.option_id END AS option_id
       FROM transactions t
       JOIN superannuation_funds f ON f.id = $2
       LEFT JOIN superannuation_settings st ON st.user_id = f.user_id
       LEFT JOIN super_option_rows r ON r.transaction_id = t.id
      WHERE t.user_id = $1 AND t.account_id = $3 AND ${LEDGER_MOVEMENT_PREDICATE}
        AND t.transaction_date <= $5
      ORDER BY t.transaction_date, t.created_at, t.id`,
    [userId, fund.fundId, fund.ledgerId, fund.earningsCategoryId, todayYMD()],
  );
  return {
    decimals: fund.decimals,
    openingBalance: fund.openingBalance,
    options,
    splits: splits.map((s) => ({
      effectiveDate: s.effectiveDate,
      optionId: s.optionId,
      weight: Math.round(s.percent * 100),
    })),
    rows: rows.map((r) => ({
      date: r.date,
      amount: Number(r.amount),
      kind: r.is_earnings ? "earnings" : r.is_fee ? "fee" : "capital",
      optionId: r.option_id,
    })),
    switches,
  };
}
