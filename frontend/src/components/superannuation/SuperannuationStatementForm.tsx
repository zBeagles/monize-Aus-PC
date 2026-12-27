'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { getErrorMessage } from '@/lib/errors';
import { entryDecimalPlaces } from '@/lib/format';
import { superannuationApi } from '@/lib/superannuation';
import type { Account } from '@/types/account';

interface SuperannuationStatementFormProps {
  account: Account;
  onRecorded: () => void;
  /** Set for one investment option's statement. */
  option?: { id: string; name: string };
}

/**
 * Records the balance a fund states for a balance-tracked investment
 * (docs/specs/superannuation.md 5c). The server works out the earnings.
 */
export function SuperannuationStatementForm({ account, onRecorded, option }: SuperannuationStatementFormProps) {
  const t = useTranslations('taxes.superannuation');
  const { formatCurrency } = useNumberFormat();
  const today = useFinancialToday();
  const [date, setDate] = useState(today);
  const [balance, setBalance] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const record = async () => {
    if (balance === undefined || !date) return;
    setBusy(true);
    try {
      const { earnings } = option
        ? await superannuationApi.recordOptionBalance(account.id, option.id, date, balance)
        : await superannuationApi.recordBalance(account.id, date, balance);
      toast.success(
        earnings === 0
          ? t('toasts.balanceUnchanged')
          : t('toasts.balanceRecorded', { amount: formatCurrency(earnings, account.currencyCode) }),
      );
      setBalance(undefined);
      onRecorded();
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.balanceFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {!option && <p className="text-sm text-gray-600 dark:text-gray-400">{t('statement.help')}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-48">
          <DateInput label={t('statement.date')} value={date} onDateChange={setDate} />
        </div>
        <div className="w-full sm:w-56">
          <CurrencyInput
            id={`statement-balance-${option?.id ?? account.id}`}
            label={t('statement.balance')}
            aria-label={t('statement.balanceOf', { name: option?.name ?? account.name })}
            decimalPlaces={entryDecimalPlaces(account.currencyCode)}
            allowNegative={false}
            value={balance}
            onChange={setBalance}
          />
        </div>
        <Button variant="outline" disabled={busy || balance === undefined || !date} onClick={record}>
          {t('statement.record')}
        </Button>
      </div>
    </div>
  );
}
