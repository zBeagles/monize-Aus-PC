'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { fireApi, refusalReason, returnMixIsComplete } from '@/lib/fire';
import { createLogger } from '@/lib/logger';
import type { FireAnalysisOptions, FireAnalysisResult, FireInputs } from '@/types/fire';
import { PercentField, WholeField } from './FireFields';
import { FireStressResults } from './FireStressResults';
import { FireTargetsCard } from './FireTargetsCard';

const logger = createLogger('FireAnalysisView');

const STARTING_OPTIONS: FireAnalysisOptions = { crashFall: 0.3, shareOfShares: 0.7, volatility: 0.12 };

interface FireAnalysisViewProps {
  inputs: FireInputs;
}

interface AnalysisState {
  /** What was asked, serialised, so an answer to older assumptions says so. */
  key: string;
  result: FireAnalysisResult | null;
  /** The server's reason when it refused. */
  message: string | null;
}

/**
 * Stress tests and "what would it take?" for the assumptions on screen. It
 * runs thousands of projections, so it runs when asked, not on every edit.
 */
export function FireAnalysisView({ inputs }: FireAnalysisViewProps) {
  const t = useTranslations('fire.analysis');
  const [retireYear, setRetireYear] = useState<number | null>(null);
  const [options, setOptions] = useState(STARTING_OPTIONS);
  const [running, setRunning] = useState(false);
  const [state, setState] = useState<AnalysisState | null>(null);
  const key = JSON.stringify([inputs, retireYear, options]);
  const complete = returnMixIsComplete(inputs);

  const run = () => {
    setRunning(true);
    fireApi
      .analyse(inputs, retireYear, options)
      .then((result) => setState({ key, result, message: null }))
      .catch((error) => {
        logger.error(error);
        setState({ key, result: null, message: refusalReason(error) });
      })
      .finally(() => setRunning(false));
  };

  const analysis = state?.result?.analysis ?? null;
  const stale = state !== null && state.key !== key;

  return (
    <>
      <section className={`${CARD_CLASS} p-4`}>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>
        <div className="mt-4 grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <WholeField label={t('retireYear')} value={retireYear} min={1900} max={2200} onChange={setRetireYear} />
          <PercentField
            label={t('crashFall')}
            value={options.crashFall}
            onChange={(crashFall) => setOptions({ ...options, crashFall })}
          />
          <PercentField
            label={t('shareOfShares')}
            value={options.shareOfShares}
            onChange={(shareOfShares) => setOptions({ ...options, shareOfShares })}
          />
          <PercentField
            label={t('volatility')}
            value={options.volatility}
            onChange={(volatility) => setOptions({ ...options, volatility })}
          />
        </div>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('optionsHelp')}</p>
        <Button className="mt-3" onClick={run} isLoading={running} disabled={!complete}>
          {t('run')}
        </Button>
        {!complete && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="status">
            {t('mixIncomplete')}
          </p>
        )}
        {stale && !running && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="status">
            {t('stale')}
          </p>
        )}
        {state !== null && state.result === null && !running && (
          <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">
            {state.message ?? t('failed')}
          </p>
        )}
        {state?.result && analysis === null && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="status">
            {t('noFireYear')}
          </p>
        )}
      </section>
      {analysis && state?.result && (
        <div className={`space-y-6 ${stale || running ? 'opacity-60' : ''}`}>
          <FireTargetsCard analysis={analysis} currency={state.result.currency} />
          <FireStressResults analysis={analysis} currency={state.result.currency} />
        </div>
      )}
    </>
  );
}
