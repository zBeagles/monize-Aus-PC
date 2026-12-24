'use client';

import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { FireSummary } from '@/types/fire';

interface FireSummaryCardProps {
  summary: FireSummary;
}

interface Figure {
  key: string;
  value: string;
  tooltip?: string;
}

/**
 * The headline answers: the FIRE year, the age, preservation, the outside-super
 * buffer then, when the money runs out and whether more super would help.
 * A figure the projection could not reach says why rather than showing zero.
 */
export function FireSummaryCard({ summary }: FireSummaryCardProps) {
  const t = useTranslations('fire.summary');
  const { formatCurrency, formatNumber, formatPercent } = useNumberFormat();
  const reached = summary.fireYear !== null;
  const ownRate = summary.withdrawalRate;

  const figures: Figure[] = [
    {
      key: 'yearsToFire',
      value:
        summary.yearsToFire === null
          ? t('notReached')
          : summary.yearsToFire === 0
            ? t('now')
            : t('years', { count: summary.yearsToFire }),
    },
    {
      key: 'fireYear',
      value: summary.fireYear === null ? t('notReached') : String(summary.fireYear),
    },
    {
      key: 'ageAtFire',
      value: summary.ageAtFire === null ? t('notReached') : formatNumber(summary.ageAtFire, 0),
    },
    {
      key: 'preservation',
      value: t('preservationValue', {
        age: formatNumber(summary.preservationAge, 0),
        year: String(summary.preservationYear),
      }),
    },
    {
      key: 'nonSuperAtPreservation',
      value:
        summary.nonSuperAtPreservation === null
          ? t('alreadyPreserved')
          : formatCurrency(summary.nonSuperAtPreservation),
      tooltip: t('nonSuperAtPreservationHelp'),
    },
    {
      key: 'fundsRunOut',
      value: !reached
        ? t('notReached')
        : summary.fundsRunOutYear === null
          ? t('lastsToHorizon', { year: String(summary.horizonEndYear) })
          : t('runsOutValue', {
              year: String(summary.fundsRunOutYear),
              age: formatNumber(summary.fundsRunOutAge as number, 0),
            }),
      tooltip: t('fundsRunOutHelp'),
    },
    {
      key: 'agePension',
      value:
        summary.agePensionFromYear === null
          ? t('agePensionNever')
          : t('agePensionFrom', { year: String(summary.agePensionFromYear) }),
      tooltip: t('agePensionHelp'),
    },
    {
      key: 'additionalSuper',
      value:
        summary.additionalSuperHelps === null
          ? t('notReached')
          : summary.additionalSuperHelps
            ? t('additionalSuperYes')
            : t('additionalSuperNo'),
      tooltip: t('additionalSuperHelp'),
    },
    {
      key: 'withdrawalRate',
      value:
        ownRate === null
          ? t('notReached')
          : ownRate.rate === null || ownRate.spending === null
            ? t('withdrawalRateNone')
            : t('withdrawalRateValue', {
                rate: formatPercent(ownRate.rate * 100),
                spending: formatCurrency(ownRate.spending),
              }),
      tooltip: t('withdrawalRateHelp'),
    },
  ];

  return (
    <section className={`${CARD_CLASS} p-4`} aria-live="polite">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
        {reached
          ? summary.yearsToFire === 0
            ? t('headlineNow')
            : t('headline', { year: String(summary.fireYear), count: summary.yearsToFire as number })
          : t('headlineNever', { year: String(summary.horizonEndYear) })}
      </h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('todaysDollars')}</p>
      <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {figures.map(({ key, value, tooltip }) => (
          <div key={key}>
            <dt className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
              {t(`labels.${key}`)}
              {tooltip && <InfoTooltip text={tooltip} />}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
