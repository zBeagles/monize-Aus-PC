'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { NumericInput } from '@/components/ui/NumericInput';
import { exchangeRatesApi } from '@/lib/exchange-rates';
import { getErrorMessage } from '@/lib/errors';

/** `"USD->AUD"` into its two codes; anything else is not a pair. */
export function parseRatePair(pair: string): { from: string; to: string } | null {
  const match = /^([A-Z0-9]{2,10})->([A-Z0-9]{2,10})$/.exec(pair);
  return match ? { from: match[1], to: match[2] } : null;
}

interface ManualRateEntryProps {
  /** The pairs the summary had no rate for, as the server names them (`"USD->AUD"`). */
  pairs: readonly string[];
  /** Called after a rate was stored, so the figures are asked again. */
  onSaved: () => void;
}

/**
 * Lets the reader type today's rate for a pair no provider answered, such as
 * when internet access is off. The server keeps a rate already stored for
 * today, and a provider's later observation replaces the typed one.
 */
export function ManualRateEntry({ pairs, onSaved }: ManualRateEntryProps) {
  const t = useTranslations('investments');
  const [typed, setTyped] = useState<Record<string, number | undefined>>({});
  const [savingPair, setSavingPair] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});

  const parsed = pairs.flatMap((pair) => {
    const codes = parseRatePair(pair);
    return codes ? [{ pair, ...codes }] : [];
  });
  if (parsed.length === 0) return null;

  const save = async (pair: string, from: string, to: string) => {
    const rate = typed[pair];
    if (rate === undefined || !(rate > 0)) return;
    setSavingPair(pair);
    try {
      const result = await exchangeRatesApi.saveManualRate(from, to, rate);
      setMessages((prev) => ({
        ...prev,
        [pair]: result.saved ? t('manualRate.saved') : t('manualRate.alreadyStored'),
      }));
      onSaved();
    } catch (error) {
      setMessages((prev) => ({ ...prev, [pair]: getErrorMessage(error, t('manualRate.failed')) }));
    } finally {
      setSavingPair(null);
    }
  };

  return (
    <div className="mt-3 space-y-3">
      <p>{t('manualRate.intro')}</p>
      {parsed.map(({ pair, from, to }) => (
        <div key={pair} className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-56">
            <NumericInput
              label={t('manualRate.label', { from, to })}
              value={typed[pair]}
              onChange={(value) => setTyped((prev) => ({ ...prev, [pair]: value }))}
              decimalPlaces={10}
              min={0}
            />
          </div>
          <Button
            size="sm"
            onClick={() => void save(pair, from, to)}
            isLoading={savingPair === pair}
            disabled={!((typed[pair] ?? 0) > 0)}
          >
            {t('manualRate.save')}
          </Button>
          {messages[pair] && <p className="w-full text-xs">{messages[pair]}</p>}
        </div>
      ))}
    </div>
  );
}
