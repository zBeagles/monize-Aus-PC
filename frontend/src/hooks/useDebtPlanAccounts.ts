'use client';

import { useMemo } from 'react';
import { accountsApi } from '@/lib/accounts';
import {
  buildLoanProjectionInput,
  deriveLoanPaymentHistory,
  diagnoseLoanProjection,
  resolveCurrentLoanTerms,
  fetchAllAccountTransactions,
  fetchLoanInterestTransactions,
  type LoanProjectionUnavailableReason,
} from '@/lib/loan-history';
import { loanRateChangesApi, supportsRateChanges } from '@/lib/loan-rate-changes';
import { scheduledTransactionsApi } from '@/lib/scheduled-transactions';
import { isDebtSettled } from '@/lib/loan-figures';
import type { LoanScheduleInput } from '@/lib/loan-schedule';
import { useReportData } from '@/hooks/useReportData';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { LIABILITY_ACCOUNT_TYPES, type Account } from '@/types/account';

export interface DebtPlanAccount {
  account: Account;
  /** Cards and lines of credit: the reader states the repayment. */
  revolving: boolean;
  /** A loan's projection, or null for a revolving debt or an unusable loan. */
  input: LoanScheduleInput | null;
  /** Why a loan cannot be projected. */
  reason: LoanProjectionUnavailableReason | null;
  /** The projection ends in a lump sum (an interest-only mortgage). */
  balloon: boolean;
}

/** Every open account that owes money, with what each loan is projected from. */
export function useDebtPlanAccounts() {
  const todayYmd = useFinancialToday();
  const { data, isLoading, error, reload } = useReportData(async () => {
    const all = await accountsApi.getAll(true);
    const owing = all.filter(
      (a) =>
        !a.isClosed &&
        LIABILITY_ACCOUNT_TYPES.has(a.accountType) &&
        !isDebtSettled(a.currentBalance),
    );
    // One failed history fails the report: a plan missing a debt's history
    // would project it from nothing.
    return Promise.all(
      owing.map(async (account) => {
        if (!supportsRateChanges(account)) return { account, history: null };
        const [transactions, interestTransactions, rateChanges, projectionAnchor] =
          await Promise.all([
            fetchAllAccountTransactions(account.id),
            fetchLoanInterestTransactions(account),
            loanRateChangesApi.getAll(account.id),
            scheduledTransactionsApi.getLoanProjectionAnchor(account.id),
          ]);
        return {
          account,
          history: { transactions, interestTransactions, rateChanges, projectionAnchor },
        };
      }),
    );
  }, []);

  const debts = useMemo<DebtPlanAccount[]>(
    () =>
      (data ?? []).flatMap(({ account, history }): DebtPlanAccount[] => {
        if (!history) {
          return [{ account, revolving: true, input: null, reason: null, balloon: false }];
        }
        const payments = deriveLoanPaymentHistory(
          account,
          history.transactions,
          history.rateChanges,
          history.interestTransactions,
          todayYmd,
        );
        // Anchored as the loan page is: the next scheduled repayment's date and
        // the debt through it.
        const { projectionAnchor, rateChanges } = history;
        const input = buildLoanProjectionInput(account, payments, rateChanges, projectionAnchor, todayYmd);
        const reason = input
          ? null
          : diagnoseLoanProjection(account, payments, rateChanges, projectionAnchor, todayYmd);
        // Today's history can clear a loan the stored balance still shows.
        if (reason === 'paid-off') return [];
        const terms = resolveCurrentLoanTerms(account, payments, rateChanges, projectionAnchor, todayYmd);
        const balloon = terms.finalPayment !== null;
        return [{ account, revolving: false, input, reason, balloon }];
      }),
    [data, todayYmd],
  );

  return { debts, todayYmd, isLoading, error, reload };
}
