import { returnedRows } from "../common/db/query-result";
import { investmentEffectStatusSql } from "../securities/investment-row-effects.util";
import { STATEMENT_ACCOUNTS_SQL } from "./statement-balance-accounts.util";

/** Runs one parameterized statement through the caller's scoped door. */
export type InceptionQuery = (
  sql: string,
  params: unknown[],
) => Promise<unknown>;

/**
 * The scope's earliest investment transaction date, or the first recorded day
 * of a super investment tracked by statement balance where that is earlier;
 * `null` when it has neither. Rows as EFFECTS: a VOID row records something that did not happen, so
 * it cannot be the day a portfolio started (`investmentEffectStatusSql`).
 *
 * The one spelling of "when did this portfolio start". The period result's
 * `all` window, the batch route's history gate and the sampled long-range
 * value series all open from it, so the chart and the figures under it cannot
 * open on different days (`docs/specs/portfolio-period-result.md` section
 * 10.9).
 */
export async function loadFirstInvestmentDate(
  query: InceptionQuery,
  userId: string,
  accountIds: string[],
): Promise<string | null> {
  if (accountIds.length === 0) return null;
  const rows = returnedRows<{ date: string | null }>(
    await query(
      `WITH sb AS (${STATEMENT_ACCOUNTS_SQL})
       SELECT TO_CHAR(LEAST(
                (SELECT MIN(it.transaction_date)
                   FROM investment_transactions it
                  WHERE it.user_id = $1
                    AND it.account_id = ANY($2::UUID[])
                    -- Rows as EFFECTS: renders it.status != 'VOID', because a
                    -- void row records something that did not happen.
                    AND ${investmentEffectStatusSql("it")}),
                (SELECT MIN(sb.first_date) FROM sb)
              ), 'YYYY-MM-DD') AS date`,
      [userId, accountIds],
    ),
  );
  return rows[0]?.date ?? null;
}
