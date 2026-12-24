import { SUPER_FUND_SECURITY_TYPE } from "../securities/security-enums";

/**
 * The investment account behind `accountAlias` is a fund without a saved
 * `superannuation_funds` row, because it has traded a Super Fund security. A
 * cash half is not one itself: its brokerage is.
 */
export function detectedSuperFundSql(accountAlias: string): string {
  return `(${accountAlias}.account_type = 'INVESTMENT'
    AND ${accountAlias}.account_sub_type IS DISTINCT FROM 'INVESTMENT_CASH'
    AND EXISTS (
      SELECT 1 FROM investment_transactions it
        JOIN securities s ON s.id = it.security_id
       WHERE it.account_id = ${accountAlias}.id
         AND it.user_id = ${accountAlias}.user_id
         AND it.status != 'VOID'
         AND s.security_type = '${SUPER_FUND_SECURITY_TYPE}'
    ))`;
}

/**
 * No row of this account belongs to a household cash measure: it is a
 * superannuation fund, saved or detected, or the other half of one. A closed
 * fund still is one, so its history stays out of the reports. What happens inside super is
 * taxed there and is not the member's income or spending
 * (docs/specs/superannuation.md 5e). `userColumn` and `accountColumn` are SQL
 * column references, never values.
 */
export function superFundAccountExclusionSql(
  userColumn: string,
  accountColumn: string,
): string {
  return `NOT EXISTS (
    SELECT 1 FROM accounts sfa
    WHERE sfa.user_id = ${userColumn}
      AND (sfa.id = ${accountColumn} OR sfa.linked_account_id = ${accountColumn})
      AND (EXISTS (
        SELECT 1 FROM superannuation_funds sf
        WHERE sf.account_id = sfa.id AND sf.user_id = sfa.user_id
      ) OR ${detectedSuperFundSql("sfa")})
  )`;
}

/**
 * Exclude from a cash measure this owner's configured asset valuation
 * categories, and every row inside a superannuation fund.
 */
export function assetValueChangeExclusionSql(
  transactionAlias: string,
  splitAlias?: string,
): string {
  const category = splitAlias
    ? `COALESCE(${splitAlias}.category_id, ${transactionAlias}.category_id)`
    : `${transactionAlias}.category_id`;
  return `(NOT EXISTS (
    SELECT 1 FROM accounts ax
    WHERE ax.user_id = ${transactionAlias}.user_id
      AND ax.asset_category_id IS NOT NULL
      AND ax.asset_category_id = ${category}
  ) AND ${superFundAccountExclusionSql(
    `${transactionAlias}.user_id`,
    `${transactionAlias}.account_id`,
  )})`;
}
