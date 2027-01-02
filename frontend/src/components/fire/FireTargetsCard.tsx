'use client';

import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { FireAnalysis, FireWithdrawalRate } from '@/types/fire';

interface FireTargetsCardProps {
  analysis: FireAnalysis;
  currency: string;
}

/** What it would take to stop work in the chosen year and have the money last. */
export function FireTargetsCard({ analysis, currency }: FireTargetsCardProps) {
  const t = useTranslations('fire.targets');
  const { formatCurrency, formatPercent } = useNumberFormat();
  const { targets, retireYear, expected } = analysis;
  const year = String(retireYear);
  // The oldest person's age in the first year no longer tested.
  const lastAge = String(analysis.retireAge + analysis.endYear - retireYear);
  const lasts = expected.ranOutYear === null;
  const money = (v: number | null) => (v === null ? t('noAmount') : formatCurrency(v, currency));
  const ownRate = ({ rate, spending }: FireWithdrawalRate) =>
    spending === null
      ? t('noSpending')
      : rate === null
        ? t('nothingHeld')
        : t('ownRate', { rate: formatPercent(rate * 100), spending: formatCurrency(spending, currency) });
  const extra = (v: number | null) => (v === 0 ? t('nothingMore') : money(v));

  const figures = [
    {
      key: 'extraSavings',
      // No amount for a year already here is not the same as none being enough.
      value:
        targets.extraSavingsAYear === null && targets.extraToday !== null
          ? t('noWorkingYears')
          : extra(targets.extraSavingsAYear),
    },
    { key: 'extraToday', value: extra(targets.extraToday) },
    { key: 'mostSpending', value: targets.mostSpending === null ? t('noSpending') : money(targets.mostSpending) },
    { key: 'withdrawalRate', value: ownRate(targets.withdrawalRate) },
    { key: 'plannedRate', value: ownRate(targets.plannedRate) },
    {
      key: 'pastMarketsRate',
      value: targets.pastMarketsRate === null ? t('noPastPeriod') : ownRate(targets.pastMarketsRate),
    },
    { key: 'fireNumber', value: money(targets.fireNumber) },
    {
      key: 'progress',
      value:
        targets.fireNumber === null
          ? t('noAmount')
          : targets.fireNumber === 0
            ? formatPercent(100, 0)
            : formatPercent((targets.heldNow / targets.fireNumber) * 100, 0),
    },
    { key: 'expectedThen', value: money(targets.expectedThen) },
    {
      key: 'coast',
      value:
        targets.coast === null
          ? t('coastNever')
          : t('coastValue', {
              year: String(targets.coast.year),
              balance: formatCurrency(targets.coast.balance, currency),
            }),
    },
  ];

  return (
    <section className={`${CARD_CLASS} p-4`} aria-live="polite">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title', { year })}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        {lasts
          ? t('lasts', { year, age: String(analysis.retireAge) })
          : t('runsOut', {
              year,
              age: String(analysis.retireAge),
              outYear: String(expected.ranOutYear),
              outAge: String(expected.ranOutAge),
            })}
      </p>
      <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {figures.map(({ key, value }) => (
          <div key={key}>
            <dt className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
              {t(`labels.${key}`, { year, lastAge })}
              <InfoTooltip
                text={t(`tips.${key}`, {
                  year,
                  lastAge,
                  spending: formatCurrency(targets.plannedSpending, currency),
                })}
              />
            </dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
