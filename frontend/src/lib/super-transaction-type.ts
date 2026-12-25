import type { Transaction } from '@/types/transaction';
import {
  DEDUCTION_ROLES,
  roleField,
  SUPER_ROLES,
  type SuperannuationFund,
  type SuperannuationSettings,
  type SuperTransactionData,
  type SuperTransactionType,
} from '@/types/superannuation';

/** The account a fund's money sits in: the cash half of a pair, or itself. */
export const fundLedgerId = (fund: SuperannuationFund): string =>
  fund.linkedAccountId ?? fund.accountId;

export const isSuperDeduction = (type: SuperTransactionType): boolean =>
  (DEDUCTION_ROLES as readonly string[]).includes(type);

/**
 * Whether the fund form can edit this row. A transfer, a split, a trade's cash
 * leg and a foreign entry have parts it does not show, and a reconciled row is
 * warned about by the full form.
 */
export function isPlainSuperRow(row: Transaction): boolean {
  return (
    !row.isTransfer &&
    !row.isSplit &&
    !row.linkedInvestmentTransactionId &&
    row.originalAmount == null &&
    row.status !== 'RECONCILED'
  );
}

/** Reads a ledger row back into what the fund form saves. */
export function readSuperRow(
  row: Transaction,
  fund: SuperannuationFund,
  settings: SuperannuationSettings,
): SuperTransactionData {
  const amount = Number(row.amount);
  const shared = { date: row.transactionDate, description: row.description ?? null };
  const categoryId = row.categoryId ?? null;
  const role = categoryId
    ? SUPER_ROLES.find((r) => settings[roleField(r)] === categoryId)
    : undefined;
  if (role) {
    return { ...shared, type: role, amount: isSuperDeduction(role) ? -amount : amount };
  }
  if (categoryId && categoryId === fund.earningsCategoryId) {
    return { ...shared, type: 'earnings', amount };
  }
  return {
    ...shared,
    type: 'other',
    amount: Math.abs(amount),
    direction: amount < 0 ? 'out' : 'in',
    categoryId,
  };
}
