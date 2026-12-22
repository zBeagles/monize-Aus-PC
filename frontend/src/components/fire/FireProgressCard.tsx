'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ChartActiveDot } from '@/components/ui/ChartActiveDot';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { ChartTooltip } from '@/components/reports/ChartTooltip';
import { useDateFormat } from '@/hooks/useDateFormat';
import { chartColors } from '@/lib/chart-colors';
import { CHART_GRID_PROPS } from '@/lib/chart-style';
import { fireApi } from '@/lib/fire';
import { createLogger } from '@/lib/logger';
import type { FireProgressPoint, FireProgressReport, FireScenario } from '@/types/fire';

const logger = createLogger('FireProgressCard');

interface FireProgressCardProps {
  scenarios: FireScenario[];
  selectedId: string | null;
}

interface ProgressState {
  /** The saved scenarios the record was made from, serialised. */
  key: string;
  /** null when it could not be recorded or read. */
  report: FireProgressReport | null;
}

/**
 * How the chosen scenario's FIRE year has moved. Opening the planner records
 * this month's answer for every saved scenario, and saving one records it
 * again, so the history builds without anyone keeping it.
 */
export function FireProgressCard({ scenarios, selectedId }: FireProgressCardProps) {
  const t = useTranslations('fire.progress');
  const { formatMonth } = useDateFormat();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ProgressState | null>(null);
  const key = JSON.stringify(scenarios.map((s) => [s.id, s.updatedAt]));
  const hasScenarios = scenarios.length > 0;

  useEffect(() => {
    if (!hasScenarios) return;
    let cancelled = false;
    fireApi
      .recordProgress()
      .then((report) => {
        if (!cancelled) setState({ key, report });
      })
      .catch((error) => {
        logger.error(error);
        if (!cancelled) setState({ key, report: null });
      });
    return () => {
      cancelled = true;
    };
  }, [key, hasScenarios]);

  if (selectedId === null) return null;
  const answered = state !== null && state.key === key;
  const report = answered ? state.report : null;
  const points = report?.scenarios.find((s) => s.scenarioId === selectedId)?.points ?? [];
  const missed = report?.notRecorded.find((s) => s.scenarioId === selectedId);

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400" role="status">
            {!answered ? t('loading') : report === null ? t('failed') : <Movement points={points} />}
          </p>
        </div>
        {points.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? t('hide') : t('show')}
          </Button>
        )}
      </div>
      {missed && (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="alert">
          {missed.reason ? t('notRecorded', { reason: missed.reason }) : t('notRecordedFault')}
        </p>
      )}
      {open && points.length > 1 && (
        <div className="mt-4 h-56" role="img" aria-label={t('ariaLabel')}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={points.map((p) => ({ month: formatMonth(p.month), fireYear: p.fireYear }))}
              margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
            >
              <CartesianGrid {...CHART_GRID_PROPS} />
              <XAxis dataKey="month" tick={{ fill: chartColors.axis, fontSize: 12 }} stroke={chartColors.grid} />
              <YAxis
                domain={['dataMin - 1', 'dataMax + 1']}
                allowDecimals={false}
                tickFormatter={(v: number) => String(v)}
                tick={{ fill: chartColors.axis, fontSize: 12 }}
                stroke={chartColors.grid}
                width={50}
              />
              <Tooltip content={<ChartTooltip formatValue={(v) => String(v)} />} />
              <Line
                type="linear"
                dataKey="fireYear"
                name={t('columns.fireYear')}
                stroke={chartColors.primary}
                activeDot={ChartActiveDot}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {open && points.length > 0 && (
        <div className="mt-4 max-h-72 overflow-auto">
          <table className={TABLE_CLASS}>
            <thead>
              <tr>
                <Th>{t('columns.month')}</Th>
                <Th align="right">{t('columns.fireYear')}</Th>
                <Th align="right">{t('columns.fundsRunOut')}</Th>
                <Th>{t('columns.note')}</Th>
              </tr>
            </thead>
            <tbody className={TABLE_BODY_CLASS}>
              {[...points].reverse().map((p) => (
                <tr key={p.month}>
                  <Td>{formatMonth(p.month)}</Td>
                  <Td align="right">{p.fireYear === null ? t('notReached') : String(p.fireYear)}</Td>
                  <Td align="right">
                    {p.fundsRunOutYear !== null
                      ? String(p.fundsRunOutYear)
                      : p.fireYear === null
                        ? t('notReached')
                        : t('lasts')}
                  </Td>
                  <Td>{p.assumptionsChanged && <Badge variant="blue">{t('assumptionsChanged')}</Badge>}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** One sentence on how far the FIRE year has moved since the first record. */
function Movement({ points }: { points: FireProgressPoint[] }) {
  const t = useTranslations('fire.progress');
  const { formatMonth } = useDateFormat();
  if (points.length < 2) return <>{t('started')}</>;
  const first = points[0];
  const last = points[points.length - 1];
  const since = formatMonth(first.month);
  if (first.fireYear === null || last.fireYear === null) {
    if (first.fireYear === last.fireYear) return <>{t('stillNotReached', { since })}</>;
    return last.fireYear === null
      ? <>{t('nowNotReached', { since, from: String(first.fireYear) })}</>
      : <>{t('nowReached', { since, to: String(last.fireYear) })}</>;
  }
  const moved = last.fireYear - first.fireYear;
  if (moved === 0) return <>{t('unchanged', { since, year: String(last.fireYear) })}</>;
  return (
    <>
      {t(moved < 0 ? 'sooner' : 'later', {
        since,
        from: String(first.fireYear),
        to: String(last.fireYear),
        count: Math.abs(moved),
      })}
    </>
  );
}
