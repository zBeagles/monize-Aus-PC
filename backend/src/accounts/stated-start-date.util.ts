import { AccountType } from "./entities/account.entity";

/**
 * The account types whose `date_acquired` says when the account started: the
 * day an asset was acquired, or the day a loan or mortgage was drawn. Those
 * three open at a balance their first ledger row does not date (a price paid, a
 * sum advanced), so without the date the balance appears only from the first
 * transaction, which for a loan is the first repayment. On any other type a
 * stray value is ignored.
 */
const DATED_ACCOUNT_TYPES: ReadonlySet<string> = new Set([
  AccountType.ASSET,
  AccountType.LOAN,
  AccountType.MORTGAGE,
]);

/**
 * The value of `dateAcquired` when it dates this account's start, else null.
 * The one reader of the rule: net worth history, its provisional counts and
 * the balances-as-of report all zero an account before the same day.
 */
export function statedStartDate<T>(
  accountType: string,
  dateAcquired: T | null | undefined,
): T | null {
  return dateAcquired && DATED_ACCOUNT_TYPES.has(accountType)
    ? dateAcquired
    : null;
}
