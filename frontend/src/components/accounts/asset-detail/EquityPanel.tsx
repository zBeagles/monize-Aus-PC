'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { BalanceHistoryChart } from '@/components/transactions/BalanceHistoryChart';
import { accountsApi } from '@/lib/accounts';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useExchangeRates } from '@/hooks/useExchangeRates';
import { PartialTotal } from '@/components/ui/PartialTotal';
import { isComplete, sumConverted } from '@/lib/currency-total';
import { amountOwed } from '@/lib/asset-equity';
import { roundMoney } from '@/lib/format';
import type { DailyBalancePoint } from '@/lib/balance-history';
import type { Account } from '@/types/account';
import { CARD_CLASS } from '@/components/ui/Card';

const logger = createLogger('EquityPanel');

interface EquityPanelProps {
  account: Account;
  /** Every loan secured on this account, closed ones included (for the history). */
  loans: Account[];
  /** Loans that can still be added. */
  loanOptions: Account[];
  assetValue: number;
  equitySeries: DailyBalancePoint[];
  currency: string;
  isLoading: boolean;
  onChanged: () => void;
}

/**
 * Equity view for a property: each loan secured on it, what they owe in total,
 * and the asset value minus that total. Loans are added and unlinked here.
 */
export function EquityPanel({
  account,
  loans,
  loanOptions,
  assetValue,
  equitySeries,
  currency,
  isLoading,
  onChanged,
}: EquityPanelProps) {
  const t = useTranslations('accountDetail-asset');
  const { formatCurrency } = useNumberFormat();
  const { convert, ratesUnavailable, ratesFailed } = useExchangeRates();
  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const setSecured = async (loanId: string, assetId: string | null) => {
    setIsSubmitting(true);
    try {
      await accountsApi.update(loanId, { securedAssetAccountId: assetId });
      toast.success(assetId ? t('equity.linked') : t('equity.unlinked'));
      setSelectedLoanId('');
      onChanged();
    } catch (error) {
      toast.error(getErrorMessage(error, t('equity.actionFailed')));
      logger.error('Failed to update the secured loan:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // The list and the current total are what is owed now; the chart is history.
  const openLoans = loans.filter((loan) => !loan.isClosed);
  const total = sumConverted(
    openLoans,
    (loan) => amountOwed(Number(loan.currentBalance)),
    (loan) => loan.currencyCode,
    (amount, from) => convert(amount, from, currency),
  );
  const equity = isComplete(total) ? roundMoney(assetValue - total.value) : null;
  // Past balances are not converted, so only one currency can be charted.
  const hasForeignLoan = loans.some((loan) => loan.currencyCode !== currency);
  const unavailableReason = () => {
    if (ratesFailed) return t('equity.ratesFailed');
    if (ratesUnavailable) return t('equity.ratesLoading');
    return t('equity.missingRate', {
      currencies: total.missingCurrencies.join(', '),
      currency,
    });
  };

  // A joint property is its owner's: nothing is linked from here.
  const picker = !account.isJoint && loanOptions.length > 0 && (
    <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
      <div className="flex-1">
        <Select
          label={t('equity.selectLoan')}
          value={selectedLoanId}
          onChange={(e) => setSelectedLoanId(e.target.value)}
          options={[
            { value: '', label: t('equity.selectLoan') },
            ...loanOptions.map((a) => ({ value: a.id, label: a.name })),
          ]}
        />
      </div>
      <Button
        onClick={() => setSecured(selectedLoanId, account.id)}
        disabled={!selectedLoanId || isSubmitting}
      >
        {t('equity.link')}
      </Button>
    </div>
  );

  return (
    <section>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
        {t('equity.title')}
      </h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{t('equity.subtitle')}</p>
      <div className={`${CARD_CLASS} p-4 space-y-4`}>
        {loans.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {loanOptions.length === 0 ? t('equity.noLoans') : t('equity.linkPrompt')}
          </p>
        ) : (
          <>
            <ul className="space-y-2">
              {openLoans.map((loan) => (
                <li key={loan.id} className="flex items-center gap-3">
                  <Link
                    href={`/accounts/${loan.id}`}
                    className="flex-1 text-sm text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {loan.name}
                  </Link>
                  <span className="text-sm text-gray-900 dark:text-gray-100">
                    {formatCurrency(amountOwed(Number(loan.currentBalance)), loan.currencyCode)}
                  </span>
                  {!account.isJoint && !loan.isJoint && (
                    <button
                      type="button"
                      onClick={() => setSecured(loan.id, null)}
                      disabled={isSubmitting}
                      aria-label={t('equity.unlinkNamed', { name: loan.name })}
                      className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                    >
                      {t('equity.unlink')}
                    </button>
                  )}
                </li>
              ))}
            </ul>

            <dl className="grid grid-cols-3 gap-4">
              <div>
                <dt className="text-xs text-gray-500 dark:text-gray-400">{t('equity.assetValue')}</dt>
                <dd className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  {formatCurrency(assetValue, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500 dark:text-gray-400">{t('equity.loanBalance')}</dt>
                <dd className="text-lg font-bold text-red-600 dark:text-red-400">
                  <PartialTotal total={total} displayCurrency={currency}>
                    {formatCurrency(total.value, currency)}
                  </PartialTotal>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500 dark:text-gray-400">{t('equity.equity')}</dt>
                {equity === null ? (
                  <dd className="text-sm text-amber-700 dark:text-amber-400">{unavailableReason()}</dd>
                ) : (
                  <dd
                    className={`text-lg font-bold ${
                      equity < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-green-600 dark:text-green-400'
                    }`}
                  >
                    {formatCurrency(equity, currency)}
                  </dd>
                )}
              </div>
            </dl>

            <div>
              <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t('equity.chartTitle')}
              </h3>
              {hasForeignLoan ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t('equity.chartMixedCurrencies', { currency })}
                </p>
              ) : (
                <BalanceHistoryChart
                  data={equitySeries}
                  isLoading={isLoading}
                  currencyCode={currency}
                  accountName={account.name}
                  hideTitle
                />
              )}
            </div>
          </>
        )}
        {picker}
      </div>
    </section>
  );
}
