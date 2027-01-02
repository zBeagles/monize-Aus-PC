'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { generateLoanSchedule } from '@/lib/loan-schedule';
import type { LoanScheduleInput } from '@/lib/loan-schedule';

interface RepaymentsStopNoticeProps {
  input: LoanScheduleInput | null;
  currencyCode: string;
  todayYmd: string;
}

/**
 * Says when a fixed-rate period ends the repayments, what is still owed then
 * and what to do (docs/specs/loan-period-reversion.md). Nothing otherwise.
 */
export function RepaymentsStopNotice({ input, currencyCode, todayYmd }: RepaymentsStopNoticeProps) {
  const t = useTranslations('accounts');
  const { formatDate } = useDateFormat();
  const { formatCurrency } = useNumberFormat();
  const balance = useMemo(
    () => (input?.repaymentsStopDate ? generateLoanSchedule(input).stoppedBalance : undefined),
    [input],
  );
  if (!input?.repaymentsStopDate || balance == null) return null;
  return (
    <p
      role="status"
      className="rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-800 dark:text-amber-200"
    >
      {t(
        input.repaymentsStopDate > todayYmd
          ? 'loanDetail.repaymentsStop.upcoming'
          : 'loanDetail.repaymentsStop.stopped',
        {
          date: formatDate(input.repaymentsStopDate),
          amount: formatCurrency(balance, currencyCode),
        },
      )}
    </p>
  );
}
