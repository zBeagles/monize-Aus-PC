'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DateInput } from '@/components/ui/DateInput';
import { NumericInput } from '@/components/ui/NumericInput';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { exchangeRatesApi } from '@/lib/exchange-rates';
import { FX_MAX_RATE_AGE_DAYS } from '@/lib/fx-rate-age';
import { getErrorMessage } from '@/lib/errors';

interface ManualDatedRateCardProps {
  /** The currency this page is about, converted from. */
  code: string;
  /** The reporting currency, converted to. */
  reportingCurrency: string;
  /** Called after a rate was stored, so the history is read again. */
  onSaved: () => void;
}

/**
 * Lets the reader type the rate for any day up to today, so an amount dated
 * then converts when no provider can be asked (internet access off). The
 * server keeps a rate already stored for that day (INV-FX-004).
 */
export function ManualDatedRateCard({ code, reportingCurrency, onSaved }: ManualDatedRateCardProps) {
  const t = useTranslations('currencyDetail');
  const today = useFinancialToday();
  const [date, setDate] = useState(today);
  const [rate, setRate] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const isFuture = date > today;
  const canSave = !!date && !isFuture && (rate ?? 0) > 0;

  const save = async () => {
    if (!canSave || rate === undefined) return;
    setSaving(true);
    setMessage(null);
    try {
      const result = await exchangeRatesApi.saveManualRate(code, reportingCurrency, rate, date);
      setMessage(
        result.saved
          ? t('manualRate.saved', { date: result.rateDate })
          : t('manualRate.alreadyStored', { date: result.rateDate }),
      );
      onSaved();
    } catch (error) {
      setMessage(getErrorMessage(error, t('manualRate.failed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="md">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
        {t('manualRate.title')}
      </h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
        {t('manualRate.intro', { days: FX_MAX_RATE_AGE_DAYS })}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-48">
          <DateInput
            label={t('manualRate.date')}
            value={date}
            max={today}
            onDateChange={(value) => setDate(value)}
            error={isFuture ? t('manualRate.futureDate') : undefined}
          />
        </div>
        <div className="w-full sm:w-56">
          <NumericInput
            label={t('manualRate.rate', { code, currency: reportingCurrency })}
            value={rate}
            onChange={setRate}
            decimalPlaces={10}
            min={0}
          />
        </div>
        <Button size="sm" onClick={() => void save()} isLoading={saving} disabled={!canSave}>
          {t('manualRate.save')}
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-2 text-sm text-gray-700 dark:text-gray-200">
          {message}
        </p>
      )}
    </Card>
  );
}
