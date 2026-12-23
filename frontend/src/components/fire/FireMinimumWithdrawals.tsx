'use client';

import { useId, useState } from 'react';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { PercentField } from './FireFields';
import type { FireInputs } from '@/types/fire';

interface FireMinimumWithdrawalsProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  /** The server's defaults: the rates the reset goes back to. */
  defaults: FireInputs;
}

/** The least that must come out of super each year in retirement, by age, folded away. */
export function FireMinimumWithdrawals({ inputs, onChange, defaults }: FireMinimumWithdrawalsProps) {
  const t = useTranslations('fire.tax.minimums');
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const rates = inputs.superMinimumWithdrawals ?? defaults.superMinimumWithdrawals;
  if (!rates) return null;
  const labelFor = (index: number): string => {
    const { fromAge } = rates[index];
    const next = rates[index + 1];
    if (!next) return t('from', { from: String(fromAge) });
    if (index === 0) return t('under', { to: String(next.fromAge) });
    return t('between', { from: String(fromAge), to: String(next.fromAge - 1) });
  };

  return (
    <>
      <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('title')}</h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={contentId}
        className="mt-2 inline-flex min-h-8 items-center gap-1 rounded text-sm font-medium text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-400"
      >
        {open ? t('hide') : t('show')}
        <ChevronDownIcon
          aria-hidden="true"
          className={`h-4 w-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id={contentId} hidden={!open}>
        {open && (
          <>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rates.map((entry, index) => (
                <PercentField
                  key={entry.fromAge}
                  label={labelFor(index)}
                  value={entry.rate}
                  onChange={(rate) =>
                    onChange({
                      ...inputs,
                      superMinimumWithdrawals: rates.map((r, i) => (i === index ? { ...r, rate } : r)),
                    })
                  }
                />
              ))}
            </div>
            <Button
              className="mt-3"
              variant="outline"
              size="sm"
              onClick={() => onChange({ ...inputs, superMinimumWithdrawals: defaults.superMinimumWithdrawals })}
            >
              {t('reset')}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
