'use client';

import { useTranslations } from 'next-intl';
import { Account } from '@/types/account';
import {
  LoanScheduleResult,
} from '@/lib/loan-schedule';
import { deriveLoanFigures } from '@/lib/loan-figures';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useChartDateFormat } from '@/hooks/useChartDateFormat';
import { useDateFormat } from '@/hooks/useDateFormat';
import {
  SummaryCardGrid,
  SummaryCardItem,
  summaryGridClass,
} from '@/components/accounts/shared/SummaryCardGrid';

interface LoanSummaryCardsProps {
  account: Account;
  /**
   * What the loan's offset accounts hold today. The payoff date and remaining
   * interest below are projected with it taken off the balance interest is
   * charged on, and their information icons say so.
   */
  offsetBalance?: number;
  /** Original loan amount (opening balance or derived from history) */
  startingBalance: number;
  /**
   * The borrower's real current installment (principal + interest) derived from
   * the payment history. Preferred over the stored `paymentAmount`, which for
   * loans that book interest separately holds only the principal part.
   */
  currentInstallment: number | null;
  /**
   * The due date `currentInstallment` is for, on a LINEAR or INTEREST_ONLY
   * mortgage whose installment changes from one due date to the next
   * (`CurrentLoanTerms.paymentDate`); null for an annuity's constant payment.
   */
  currentInstallmentDate?: string | null;
  /** An INTEREST_ONLY mortgage's bullet (`CurrentLoanTerms.finalPayment`). */
  finalPayment?: { amount: number; date: string } | null;
  /**
   * The rate in effect, resolved from the rate history the projection also uses
   * (`resolveCurrentLoanTerms`) -- NOT `account.interestRate`, which recording a
   * rate change deliberately never writes and which is therefore the OLD rate on
   * any loan whose rate was changed through the rate-history UI. Showing the
   * scalar here put "5%" on the card beside a payoff the projection had refused
   * at the real 12%.
   */
  currentAnnualRate: number | null;
  /** Projection from the current balance; null when the loan can't project */
  baseline: LoanScheduleResult | null;
}

/**
 * Key figures for the loan detail page: balance, original amount, rate,
 * payment, and the baseline projection's payoff date / remaining interest.
 */
export function LoanSummaryCards({
  account,
  offsetBalance = 0,
  startingBalance,
  currentInstallment,
  currentInstallmentDate = null,
  finalPayment = null,
  currentAnnualRate,
  baseline,
}: LoanSummaryCardsProps) {
  const t = useTranslations('accounts');
  const { formatCurrency, formatPercentTrimmed } = useNumberFormat();
  const formatChartDate = useChartDateFormat();
  const { formatDate } = useDateFormat();
  const currency = account.currencyCode;

  const frequencyLabel = account.paymentFrequency
    ? t(`loanDetail.frequency.${account.paymentFrequency}` as Parameters<typeof t>[0])
    : null;

  // No `?? account.paymentAmount` here any more, and its absence is the point:
  // `resolveCurrentLoanTerms` -- which produced `currentInstallment` -- already
  // ranks that scalar as its last candidate, so a fallback to it here was a
  // SECOND place the payment gets decided. Provably a no-op today (the resolver
  // returns null only when the scalar is itself absent or non-positive, and
  // `deriveLoanFigures` maps a non-positive installment to null regardless), but
  // one decision in one place is the rule this work exists to establish, and a
  // redundant fallback reads as a policy the card is entitled to have.
  //
  // `deriveLoanFigures` decides when each figure is known -- the same decision
  // the transactions Details sidebar shows, made once so the two cannot drift.
  const figures = deriveLoanFigures({
    currentBalance: account.currentBalance,
    currentInstallment,
    currentInstallmentDate,
    finalPayment,
    baseline,
  });

  const payoffLabel = figures.payoffDate
    ? formatChartDate(figures.payoffDate, 'MMM yyyy')
    : null;

  const cards: SummaryCardItem[] = [
    {
      label: t('loanDetail.summary.currentBalance'),
      value: formatCurrency(Math.abs(account.currentBalance), currency),
      valueClass: 'text-red-600 dark:text-red-400',
    },
    {
      label: t('loanDetail.summary.originalAmount'),
      value: formatCurrency(startingBalance, currency),
    },
    {
      label: t('loanDetail.summary.interestRate'),
      value:
        currentAnnualRate != null
          ? `${formatPercentTrimmed(currentAnnualRate)}`
          : t('loanDetail.summary.notSet'),
    },
    // A LINEAR or INTEREST_ONLY installment changes from one due date to the
    // next, so it is captioned as the next one and dated rather than shown as
    // a constant "Payment" (docs/specs/mortgage-types.md, section 5.6).
    figures.currentPaymentDate != null
      ? {
          label: t('loanDetail.summary.nextInstallment'),
          value:
            figures.currentPayment != null
              ? formatCurrency(figures.currentPayment, currency)
              : t('loanDetail.summary.notSet'),
          note: t('loanDetail.summary.dueOn', {
            date: formatDate(figures.currentPaymentDate),
          }),
        }
      : {
          label: t('loanDetail.summary.payment'),
          value:
            figures.currentPayment != null
              ? formatCurrency(figures.currentPayment, currency)
              : t('loanDetail.summary.notSet'),
          note: frequencyLabel ?? undefined,
        },
    // The bullet beside an interest-only installment, which otherwise
    // understates what is owed by the whole principal.
    ...(figures.finalPayment != null
      ? [
          {
            label: t('loanDetail.summary.finalPayment'),
            value: formatCurrency(figures.finalPayment.amount, currency),
            note: t('loanDetail.summary.dueOn', {
              date: formatDate(figures.finalPayment.date),
            }),
          },
        ]
      : []),
    {
      label: t('loanDetail.summary.estPayoff'),
      tooltip:
        offsetBalance > 0
          ? t('loanDetail.summary.estPayoffOffsetTooltip', {
              offset: formatCurrency(offsetBalance, currency),
            })
          : t('loanDetail.summary.estPayoffTooltip'),
      value: figures.isSettled
        ? t('loanDetail.summary.paidOff')
        : payoffLabel ?? t('loanDetail.summary.notAvailable'),
      valueClass: 'text-purple-600 dark:text-purple-400',
    },
    {
      label: t('loanDetail.summary.estRemainingInterest'),
      tooltip:
        offsetBalance > 0
          ? t('loanDetail.summary.estRemainingInterestOffsetTooltip', {
              offset: formatCurrency(offsetBalance, currency),
            })
          : t('loanDetail.summary.estRemainingInterestTooltip'),
      value:
        figures.remainingInterest != null
          ? formatCurrency(figures.remainingInterest, currency)
          : t('loanDetail.summary.notAvailable'),
      valueClass: 'text-orange-600 dark:text-orange-400',
    },
  ];

  return <SummaryCardGrid cards={cards} className={summaryGridClass(cards.length)} />;
}
