'use client';

import { useTranslations } from 'next-intl';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CARD_CLASS } from '@/components/ui/Card';
import { ChartActiveDot } from '@/components/ui/ChartActiveDot';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { ChartTooltip } from '@/components/reports/ChartTooltip';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { chartColors } from '@/lib/chart-colors';
import { CHART_GRID_PROPS } from '@/lib/chart-style';
import type { FireAnalysis, FireOutcome } from '@/types/fire';
import { FireYearAgeTick } from './FireYearAgeTick';

interface FireStressResultsProps {
  analysis: FireAnalysis;
  currency: string;
}

/** How many of the past runs that went worst are listed. */
const WORST_RUNS = 5;

/** Earliest to run out first, then the least left at the end. */
function worstFirst(a: FireOutcome, b: FireOutcome): number {
  return (a.ranOutYear ?? Infinity) === (b.ranOutYear ?? Infinity)
    ? a.endBalance - b.endBalance
    : (a.ranOutYear ?? Infinity) - (b.ranOutYear ?? Infinity);
}

/** The plan under a crash, past Australian markets and random returns. */
export function FireStressResults({ analysis, currency }: FireStressResultsProps) {
  const t = useTranslations('fire.stress');
  const { formatCurrency, formatCurrencyAxis, formatPercent, formatNumber } = useNumberFormat();
  const planned = analysis.targets.plannedRate;
  const { expected, crashes, inflationShock, history, random, retireYear } = analysis;
  const money = (v: number) => formatCurrency(v, currency);
  const ending = (o: FireOutcome) =>
    o.ranOutYear === null
      ? t('lasts')
      : t('runsOut', { year: String(o.ranOutYear), age: String(o.ranOutAge) });

  const outcomes = (rows: { key: string; label: string; outcome: FireOutcome }[], heading: string) => (
    <div className="mt-3 overflow-x-auto">
      <table className={TABLE_CLASS}>
        <thead>
          <tr>
            <Th>{heading}</Th>
            <Th>{t('columns.result')}</Th>
            <Th align="right">{t('columns.left', { year: String(analysis.endYear) })}</Th>
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {rows.map(({ key, label, outcome }) => (
            <tr key={key}>
              <Td>{label}</Td>
              <Td>{ending(outcome)}</Td>
              <Td align="right">{money(outcome.endBalance)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const plannedChance = random.lasted / random.runs;
  // The planned spending sits among the fixed chances, highest chance first.
  const chanceRows = [
    {
      ...planned,
      key: 'planned',
      chance: plannedChance,
      label: t('yourPlan', { chance: formatPercent(plannedChance * 100, 1) }),
    },
    ...random.ratesByChance.map((r) => ({
      ...r,
      key: String(r.chance),
      label: formatPercent(r.chance * 100, 0),
    })),
  ].sort((a, b) => b.chance - a.chance);
  const pastLasted = history.sequences.filter((s) => s.ranOutYear === null).length;
  const worst = [...history.sequences].sort(worstFirst).slice(0, WORST_RUNS);
  const headingClass = 'text-lg font-semibold text-gray-900 dark:text-gray-100';
  const helpClass = 'mt-1 text-sm text-gray-600 dark:text-gray-400';

  return (
    <>
      <section className={`${CARD_CLASS} p-4`}>
        <h2 className={headingClass}>{t('crashTitle')}</h2>
        <p className={helpClass}>{t('crashHelp')}</p>
        {outcomes(
          [
            { key: 'expected', label: t('noCrash'), outcome: expected },
            ...crashes.map((c) => ({
              key: String(c.crashYear),
              label:
                c.crashYear === retireYear
                  ? t('crashFirst', { year: String(c.crashYear) })
                  : t('crashLater', { year: String(c.crashYear), count: c.crashYear - retireYear }),
              outcome: c,
            })),
            { key: 'inflationShock', label: t('inflationShock', { year: String(retireYear) }), outcome: inflationShock },
          ],
          t('columns.crash'),
        )}
      </section>

      <section className={`${CARD_CLASS} p-4`}>
        <h2 className={headingClass}>{t('historyTitle')}</h2>
        {history.sequences.length === 0 ? (
          <p className={helpClass}>
            {t('historyTooLong', {
              count: analysis.endYear - retireYear,
              from: String(history.firstYear),
              to: String(history.lastYear),
            })}
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">
              {t('historyResult', {
                lasted: formatNumber(pastLasted, 0),
                total: formatNumber(history.sequences.length, 0),
              })}
            </p>
            <p className={helpClass}>
              {t('historyHelp', { from: String(history.firstYear), to: String(history.lastYear) })}
            </p>
            {outcomes(
              worst.map((s) => ({
                key: String(s.marketYear),
                label: t('startingIn', { year: String(s.marketYear) }),
                outcome: s,
              })),
              t('columns.worst'),
            )}
          </>
        )}
      </section>

      <section className={`${CARD_CLASS} p-4`}>
        <h2 className={headingClass}>{t('randomTitle')}</h2>
        <p className="mt-1 text-sm font-medium text-gray-900 dark:text-gray-100">
          {t('randomResult', {
            share: formatPercent((random.lasted / random.runs) * 100, 1),
            runs: formatNumber(random.runs, 0),
          })}{' '}
          {random.medianRanOutAge !== null && t('randomRanOut', { age: String(random.medianRanOutAge) })}
        </p>
        <p className={helpClass}>{t('randomHelp')}</p>
        <div className="mt-4 h-72" role="img" aria-label={t('chartLabel')}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={random.bands} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid {...CHART_GRID_PROPS} />
              <XAxis
                dataKey="year"
                height={44}
                tick={<FireYearAgeTick retireYear={retireYear} retireAge={analysis.retireAge} />}
                stroke={chartColors.grid}
              />
              <YAxis
                tickFormatter={(v: number) => formatCurrencyAxis(v)}
                tick={{ fill: chartColors.axis, fontSize: 12 }}
                stroke={chartColors.grid}
                width={70}
              />
              <Tooltip content={<ChartTooltip formatValue={money} />} />
              <Legend />
              <Line
                type="monotone"
                dataKey="high"
                name={t('high')}
                stroke={chartColors.income}
                strokeDasharray="4 4"
                dot={false}
                activeDot={ChartActiveDot}
              />
              <Line
                type="monotone"
                dataKey="middle"
                name={t('middle')}
                stroke={chartColors.primary}
                strokeWidth={2}
                dot={false}
                activeDot={ChartActiveDot}
              />
              <Line
                type="monotone"
                dataKey="low"
                name={t('low')}
                stroke={chartColors.expense}
                strokeDasharray="4 4"
                dot={false}
                activeDot={ChartActiveDot}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <h3 className="mt-6 text-sm font-medium text-gray-900 dark:text-gray-100">{t('ratesTitle')}</h3>
        <p className={helpClass}>{t('ratesHelp')}</p>
        <div className="mt-3 overflow-x-auto">
          <table className={TABLE_CLASS}>
            <thead>
              <tr>
                <Th>{t('columns.chance')}</Th>
                <Th align="right">{t('columns.rate')}</Th>
                <Th align="right">{t('columns.spending')}</Th>
              </tr>
            </thead>
            <tbody className={TABLE_BODY_CLASS}>
              {chanceRows.map(({ key, label, rate, spending }) => (
                <tr key={key}>
                  <Td>{label}</Td>
                  <Td align="right">{rate === null ? t('noRate') : formatPercent(rate * 100, 1)}</Td>
                  <Td align="right">{spending === null ? t('noRate') : money(spending)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
