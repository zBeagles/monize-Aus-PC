'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { NumericInput } from '@/components/ui/NumericInput';
import { parseRatePair } from '@/components/investments/ManualRateEntry';
import { useDateFormat } from '@/hooks/useDateFormat';
import { exchangeRatesApi } from '@/lib/exchange-rates';
import { getErrorMessage } from '@/lib/errors';
import { datesToCoverRun } from '@/lib/manual-rate-gaps';
import type { IncompleteDataRange } from '@/lib/incomplete-data-ranges';

/** At most this many dates are offered at once; the list is asked again after a save. */
export const MAX_GAP_DATES_SHOWN = 6;

interface RateGapEntryProps {
  /** One run of days a pair had no rate, `key` as the server names it (`"USD->AUD"`). */
  range: IncompleteDataRange;
  /** Called after a rate was stored, so the figures are asked again. */
  onSaved: () => void;
}

/**
 * Lets the reader type the rates a run of days with no rate needs, such as when
 * internet access is off. One rate covers the 45 days after it, so the run asks
 * for a rate on its first day and every 45 days after (`datesToCoverRun`). The
 * server keeps a rate already stored for a date (INV-FX-004).
 */
export function RateGapEntry({ range, onSaved }: RateGapEntryProps) {
  const t = useTranslations('reports');
  const { formatDate } = useDateFormat();
  const [typed, setTyped] = useState<Record<string, number | undefined>>({});
  const [savingDate, setSavingDate] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});

  const pair = parseRatePair(range.key);
  if (!pair) return null;
  const allDates = datesToCoverRun(range.start, range.end);
  const dates = allDates.slice(0, MAX_GAP_DATES_SHOWN);
  const hidden = allDates.length - dates.length;

  const save = async (date: string) => {
    const rate = typed[date];
    if (rate === undefined || !(rate > 0)) return;
    setSavingDate(date);
    try {
      const result = await exchangeRatesApi.saveManualRate(pair.from, pair.to, rate, date);
      setMessages((prev) => ({
        ...prev,
        [date]: result.saved
          ? t('portfolioValue.rateGap.saved')
          : t('portfolioValue.rateGap.alreadyStored'),
      }));
      onSaved();
    } catch (error) {
      setMessages((prev) => ({
        ...prev,
        [date]: getErrorMessage(error, t('portfolioValue.rateGap.failed')),
      }));
    } finally {
      setSavingDate(null);
    }
  };

  return (
    <div className="mt-2 space-y-2" data-testid="rate-gap-entry">
      {dates.map((date) => (
        <div key={date} className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-64">
            <NumericInput
              label={t('portfolioValue.rateGap.label', {
                from: pair.from,
                to: pair.to,
                date: formatDate(date),
              })}
              value={typed[date]}
              onChange={(value) => setTyped((prev) => ({ ...prev, [date]: value }))}
              decimalPlaces={10}
              min={0}
            />
          </div>
          <Button
            size="sm"
            onClick={() => void save(date)}
            isLoading={savingDate === date}
            disabled={!((typed[date] ?? 0) > 0)}
          >
            {t('portfolioValue.rateGap.save')}
          </Button>
          {messages[date] && <p className="w-full text-xs">{messages[date]}</p>}
        </div>
      ))}
      {hidden > 0 && (
        <p className="text-xs">{t('portfolioValue.rateGap.moreDates', { count: hidden })}</p>
      )}
    </div>
  );
}
