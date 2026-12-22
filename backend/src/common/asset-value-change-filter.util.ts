/**
 * No row of this account belongs to a household cash measure: it is a
 * superannuation fund, or the other half of one. What happens inside super is
 * taxed there and is not the member's income or spending
 * (docs/specs/superannuation.md 5e). `userColumn` and `accountColumn` are SQL
 * column references, never values.
 */
export function superFundAccountExclusionSql(
  userColumn: string,
  accountColumn: string,
): string {
  return `NOT EXISTS (
    SELECT 1 FROM superannuation_funds sf
    JOIN accounts sfa ON sfa.id = sf.account_id
    WHERE sf.user_id = ${userColumn}
      AND (sfa.id = ${accountColumn} OR sfa.linked_account_id = ${accountColumn})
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
