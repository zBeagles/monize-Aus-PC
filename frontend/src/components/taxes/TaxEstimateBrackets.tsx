'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MoneyField, PercentField } from '@/components/fire/FireFields';
import { Button } from '@/components/ui/Button';
import type { TaxBracket, TaxYearRates } from '@/types/tax-estimate';

const MAX_BRACKETS = 12;

interface TaxEstimateBracketsProps {
  year: number;
  rates: TaxYearRates & { custom: boolean };
  isSaving: boolean;
  onSave: (rates: TaxYearRates) => void;
  onReset: () => void;
}

/**
 * One financial year's brackets, Medicare levy rate and low-income threshold, the legislated ones
 * until the owner replaces them (docs/specs/tax-estimate.md section 5a).
 * Mounted afresh for each year, so its state starts from that year's.
 */
export function TaxEstimateBrackets({ year, rates, isSaving, onSave, onReset }: TaxEstimateBracketsProps) {
  const t = useTranslations('taxes.estimate.brackets');
  const [brackets, setBrackets] = useState(rates.brackets);
  const [levyRate, setLevyRate] = useState(rates.medicareLevyRate);
  const [levyThreshold, setLevyThreshold] = useState(rates.medicareLowerThreshold);
  const setBracket = (index: number, changes: Partial<TaxBracket>) =>
    setBrackets((prev) => prev.map((b, i) => (i === index ? { ...b, ...changes } : b)));
  const last = brackets[brackets.length - 1];

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ brackets, medicareLevyRate: levyRate, medicareLowerThreshold: levyThreshold });
      }}
    >
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title', { year })}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-400">{rates.custom ? t('custom') : t('legislated')}</p>
      {brackets.map((bracket, index) => (
        <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
          <MoneyField
            label={t('threshold', { number: index + 1 })}
            value={bracket.threshold}
            onChange={(threshold) => setBracket(index, { threshold })}
          />
          <PercentField
            label={t('rate', { number: index + 1 })}
            value={bracket.rate}
            onChange={(rate) => setBracket(index, { rate })}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={brackets.length <= 1}
            onClick={() => setBrackets((prev) => prev.filter((_b, i) => i !== index))}
            aria-label={t('removeBracket', { number: index + 1 })}
          >
            {t('remove')}
          </Button>
        </div>
      ))}
      {brackets.length < MAX_BRACKETS && (
        <Button type="button" variant="outline" size="sm" onClick={() => setBrackets((prev) => [...prev, { ...last }])}>
          {t('add')}
        </Button>
      )}
      <PercentField label={t('medicareLevyRate')} value={levyRate} onChange={setLevyRate} />
      <div>
        <MoneyField
          label={t('medicareLowerThreshold')}
          value={levyThreshold}
          onChange={setLevyThreshold}
        />
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('medicareLowerThresholdHelp')}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isSaving}>
          {t('save')}
        </Button>
        {rates.custom && (
          <Button type="button" variant="outline" disabled={isSaving} onClick={onReset}>
            {t('reset')}
          </Button>
        )}
      </div>
    </form>
  );
}
