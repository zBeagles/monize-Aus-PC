'use client';

import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { CapitalGains, CapitalGainsSummary } from '@/types/capital-gains';

type LineKey =
  | 'discountGains'
  | 'otherGains'
  | 'losses'
  | 'lossesBroughtForward'
  | 'discount';

/** In the order they are worked out; the last three come off the gains. */
const LINES: LineKey[] = ['discountGains', 'otherGains', 'losses', 'lossesBroughtForward', 'discount'];
const SUBTRACTED: ReadonlySet<LineKey> = new Set(['losses', 'lossesBroughtForward', 'discount']);

/** The year's net capital gain and how it was reached, or what is missing. */
export function CapitalGainsSummaryCard({
  result,
  summary,
}: {
  result: CapitalGains;
  summary: CapitalGainsSummary;
}) {
  const t = useTranslations('taxes.capitalGains');
  const { formatCurrency } = useNumberFormat();
  const money = (value: number) => formatCurrency(value, 'AUD');
  const known = summary.netCapitalGain !== null;
  const beyond = summary.netGainBeyondStatements;
  const hasStatements = summary.statementOtherGains !== 0 || summary.statementDiscountGains !== 0;

  return (
    <div className={`${CARD_CLASS} overflow-hidden`}>
      <div className="p-6" role="status">
        <div className="text-sm text-gray-500 dark:text-gray-400">
          {known ? t('summary.net') : t('summary.netKnown')}
        </div>
        <div className="text-3xl font-bold text-gray-900 dark:text-gray-100">
          {money(summary.netCapitalGain ?? summary.knownNetCapitalGain)}
        </div>
        {!known && (
          <div className="mt-3 space-y-1 text-sm text-amber-700 dark:text-amber-400">
            <p>{t('gaps.heading')}</p>
            <ul className="list-disc pl-5 space-y-1">
              {result.gaps.map((gap) => (
                <li key={`${gap.securityId}:${gap.accountName}:${gap.reason}`}>
                  {t(`gaps.${gap.reason}`, {
                    holding: gap.symbol ?? gap.securityName ?? '',
                    account: gap.accountName ?? '',
                    pairs: gap.pairs.join(', '),
                  })}
                </li>
              ))}
              {result.missingCurrencies.length > 0 && (
                <li>{t('gaps.statementCurrencies', { currencies: result.missingCurrencies.join(', ') })}</li>
              )}
              {result.unknownPriorYears.length > 0 && (
                <li>
                  {t('gaps.priorYears', {
                    years: result.unknownPriorYears.map((year) => t('yearOption', { year })).join(', '),
                    year: result.financialYear,
                  })}
                </li>
              )}
            </ul>
          </div>
        )}
        {summary.newRulesGain !== null && summary.newRulesGain > 0 && (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            {t('summary.newRules', { amount: money(summary.newRulesGain) })}
          </p>
        )}
        {beyond !== null && (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            {beyond < 0
              ? t('summary.estimateNegative', { amount: money(-beyond) })
              : hasStatements
                ? t('summary.estimateWithStatements', { amount: money(beyond) })
                : t('summary.estimate', { amount: money(beyond) })}
          </p>
        )}
      </div>
      <dl className={`${TABLE_BODY_CLASS} border-t border-gray-200 dark:border-gray-700`}>
        {LINES.map((line) => (
          <div key={line} className="px-6 py-2 flex items-center justify-between gap-4 text-sm">
            <dt className="text-gray-900 dark:text-gray-100">{t(`summary.lines.${line}`)}</dt>
            <dd className="text-gray-900 dark:text-gray-100 tabular-nums">
              {money(SUBTRACTED.has(line) && summary[line] !== 0 ? -summary[line] : summary[line])}
            </dd>
          </div>
        ))}
        <div className="px-6 py-2 flex items-center justify-between gap-4 text-sm font-semibold bg-gray-50 dark:bg-gray-900/50">
          <dt className="text-gray-900 dark:text-gray-100">{t('summary.lines.lossesCarriedForward')}</dt>
          <dd className="text-gray-900 dark:text-gray-100 tabular-nums">{money(summary.lossesCarriedForward)}</dd>
        </div>
      </dl>
      {hasStatements && (
        <p className="px-6 py-3 text-sm text-gray-500 dark:text-gray-400">
          {t('summary.statementsIncluded', {
            discounted: money(summary.statementDiscountGains),
            other: money(summary.statementOtherGains),
          })}
        </p>
      )}
    </div>
  );
}
