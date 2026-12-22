'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { annualSpending, fireApi } from '@/lib/fire';
import { createLogger } from '@/lib/logger';
import type { FireActualSpending } from '@/types/fire';

const logger = createLogger('FireSpendingFill');

interface FireSpendingFillProps {
  /** A home loan entered below is added to spending, so its interest must not be in both. */
  hasMortgage: boolean;
  /** Takes the year's figure worked out from the ticked categories. */
  onUse: (annual: number) => void;
}

type State =
  | { status: 'closed' | 'loading' | 'failed' }
  | { status: 'open'; spending: FireActualSpending; leftOut: ReadonlySet<string> };

/** Uncategorised spending has no id of its own. */
const keyOf = (id: string | null) => id ?? 'uncategorized';

/**
 * Fills yearly spending from what was actually spent over the last whole
 * months: every category ticked, each free to be left out, averaged to a year.
 */
export function FireSpendingFill({ hasMortgage, onUse }: FireSpendingFillProps) {
  const t = useTranslations('fire.spendingFill');
  const { formatCurrency } = useNumberFormat();
  const { formatMonth } = useDateFormat();
  const [state, setState] = useState<State>({ status: 'closed' });

  const load = () => {
    setState({ status: 'loading' });
    fireApi
      .getActualSpending()
      .then((spending) => setState({ status: 'open', spending, leftOut: new Set() }))
      .catch((error) => {
        logger.error(error);
        setState({ status: 'failed' });
      });
  };

  if (state.status !== 'open') {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={load} isLoading={state.status === 'loading'}>
          {t('open')}
        </Button>
        {state.status === 'failed' && (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {t('failed')}
          </p>
        )}
      </div>
    );
  }

  const { spending, leftOut } = state;
  const close = () => setState({ status: 'closed' });
  if (spending.window === null) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="text-sm text-gray-600 dark:text-gray-400" role="status">
          {t('noMonths')}
        </p>
        <Button variant="ghost" size="sm" onClick={close}>
          {t('close')}
        </Button>
      </div>
    );
  }

  const { window, categories, currency, missingCurrencies } = spending;
  const toggle = (key: string) => {
    const next = new Set(leftOut);
    if (!next.delete(key)) next.add(key);
    setState({ ...state, leftOut: next });
  };
  const annual = annualSpending(
    categories.filter((c) => !leftOut.has(keyOf(c.id))).map((c) => c.total),
    window.months,
  );

  return (
    <div className="mt-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
      <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
        {t('title', {
          from: formatMonth(window.from.slice(0, 7)),
          to: formatMonth(window.to.slice(0, 7)),
          count: window.months,
        })}
      </h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t(hasMortgage ? 'helpMortgage' : 'help')}</p>
      {missingCurrencies.length > 0 && (
        <p className="mt-1 text-sm text-amber-700 dark:text-amber-300" role="status">
          {t('missingRates', { currencies: missingCurrencies.join(', '), currency })}
        </p>
      )}
      {categories.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('nothingSpent')}</p>
      ) : (
        <ul className="mt-2 max-h-64 overflow-y-auto">
          {categories.map((c) => {
            const key = keyOf(c.id);
            return (
              <li key={key}>
                <label className="flex min-h-8 items-center gap-2 text-sm text-gray-900 dark:text-gray-100">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus-visible:ring-blue-500 dark:border-gray-600"
                    checked={!leftOut.has(key)}
                    onChange={() => toggle(key)}
                  />
                  <span className="flex-1">{c.name}</span>
                  <span>{formatCurrency(c.total, currency)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={annual <= 0}
          onClick={() => {
            onUse(annual);
            close();
          }}
        >
          {t('use', { amount: formatCurrency(annual, currency) })}
        </Button>
        <Button variant="ghost" size="sm" onClick={close}>
          {t('close')}
        </Button>
      </div>
    </div>
  );
}
