'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { NumericInput } from '@/components/ui/NumericInput';
import type { CapitalGainsCpi } from '@/types/capital-gains';

/** `2027-Q3` as the month the ABS names the quarter by. */
const QUARTER_MONTHS = ['march', 'june', 'september', 'december'] as const;

interface CapitalGainsCpiFormProps {
  cpi: CapitalGainsCpi[];
  missingQuarters: string[];
  isSaving: boolean;
  onSave: (quarter: string, value: number | null) => void;
}

/** The CPI index numbers that index a cost base from 1 July 2027. */
export function CapitalGainsCpiForm({ cpi, missingQuarters, isSaving, onSave }: CapitalGainsCpiFormProps) {
  const t = useTranslations('taxes.capitalGains.cpi');
  const stored = new Map(cpi.map((c) => [c.quarter, c.value]));
  const quarters = [...new Set([...stored.keys(), ...missingQuarters])].sort();
  // Only what has been typed, so a reload keeps the other unsaved entries.
  const [edits, setEdits] = useState<Record<string, number | null>>({});
  const valueOf = (quarter: string) =>
    quarter in edits ? edits[quarter] : (stored.get(quarter) ?? null);
  const name = (quarter: string) =>
    t(QUARTER_MONTHS[Number(quarter.slice(-1)) - 1], { year: Number(quarter.slice(0, 4)) });

  return (
    <div className={`${CARD_CLASS} p-6 space-y-3`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('heading')}</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400">{t('help')}</p>
      {quarters.map((quarter) => (
        <form
          key={quarter}
          className="flex items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(quarter, valueOf(quarter));
          }}
        >
          <div className="flex-1">
            <NumericInput
              label={name(quarter)}
              decimalPlaces={2}
              min={1}
              value={valueOf(quarter) ?? undefined}
              onChange={(v) => setEdits((prev) => ({ ...prev, [quarter]: v ?? null }))}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={isSaving || valueOf(quarter) === (stored.get(quarter) ?? null)}
            aria-label={t('saveLabel', { quarter: name(quarter) })}
          >
            {t('save')}
          </Button>
        </form>
      ))}
    </div>
  );
}
