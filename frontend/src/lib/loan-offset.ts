/**
 * Loan offset accounts (docs/specs/loan-offset-accounts.md): the money in a
 * loan's linked transaction and savings accounts reduces the balance its
 * interest is charged on. The server prices every scheduled bill this way
 * (`interestBearingDebt` in `backend/src/accounts/dated-offset-balance.util.ts`);
 * the projection below is the same rule.
 */

import type { Account } from '@/types/account';

/** The account types that can be a loan's offset account. */
export const OFFSET_ACCOUNT_TYPES: ReadonlySet<Account['accountType']> = new Set([
  'CHEQUING',
  'SAVINGS',
]);

/** The account types an offset account can reduce the interest of. */
export const OFFSETTABLE_LOAN_TYPES: ReadonlySet<Account['accountType']> = new Set([
  'LOAN',
  'MORTGAGE',
]);

/**
 * The balance a period's interest is charged on: the debt less the offset,
 * never below zero. A negative or absent offset offsets nothing.
 */
export function interestBearingBalance(
  balance: number,
  offsetBalance: number | null | undefined,
): number {
  const offset = offsetBalance != null && offsetBalance > 0 ? offsetBalance : 0;
  return Math.max(0, balance - offset);
}

/**
 * What a TODAY-anchored projection takes from the server's anchor answer: what
 * the loan's offset accounts hold and where its payment schedule ends. Without
 * the bill date or debt, so the surface still projects from today's balance.
 */
export async function fetchTodayProjectionFacts(
  accountId: string,
): Promise<{ offsetBalance: number; scheduleEndDate?: string }> {
  const { scheduledTransactionsApi } = await import('@/lib/scheduled-transactions');
  const answer = await scheduledTransactionsApi.getLoanProjectionAnchor(accountId);
  return {
    offsetBalance: answer.offsetBalance ?? 0,
    ...(answer.scheduleEndDate ? { scheduleEndDate: answer.scheduleEndDate } : {}),
  };
}

/** A today-anchored anchor: the offset and the schedule's end, no bill date or debt. */
export function offsetOnly(
  offsetBalance: number,
  scheduleEndDate?: string,
): {
  nextDueDate: null;
  debt: null;
  offsetBalance: number;
  scheduleEndDate?: string;
} {
  return {
    nextDueDate: null,
    debt: null,
    offsetBalance,
    ...(scheduleEndDate ? { scheduleEndDate } : {}),
  };
}
