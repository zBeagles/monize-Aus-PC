import { SECURABLE_LOAN_TYPES } from "../accounts/secured-asset-account";
import { AccountType } from "../accounts/entities/account.entity";

type Row = Record<string, unknown>;

/**
 * A backup taken before `secured_asset_account_id` holds the link the other way
 * round, on the property (`linked_loan_account_id`). Give each loan row that
 * lacks the new key its property, as the migration did; a loan two properties
 * pointed at takes the first in file order. A row that has the key, even null,
 * is left as the file says. Returns new rows; the input is not mutated.
 */
export function withSecuredAssetFromLegacyLink(accounts: Row[]): Row[] {
  const assetOfLoan = new Map<unknown, unknown>();
  for (const row of accounts) {
    const isProperty =
      row.account_type === "ASSET" || row.account_type === "OTHER";
    const loanId = row.linked_loan_account_id;
    if (isProperty && loanId && !assetOfLoan.has(loanId)) {
      assetOfLoan.set(loanId, row.id);
    }
  }
  return accounts.map((row) =>
    !("secured_asset_account_id" in row) &&
    SECURABLE_LOAN_TYPES.has(row.account_type as AccountType) &&
    assetOfLoan.has(row.id)
      ? { ...row, secured_asset_account_id: assetOfLoan.get(row.id) }
      : row,
  );
}
