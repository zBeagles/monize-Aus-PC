'use client';

import { useTranslations } from 'next-intl';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { FireRandomResult, FireWithdrawalRate } from '@/types/fire';

interface FireChanceTableProps {
  planned: FireWithdrawalRate;
  /** Random runs the planned spending lasted in, out of `runs`. */
  lasted: number;
  runs: number;
  ratesByChance: FireRandomResult['ratesByChance'];
  currency: string;
}

/** Spending and its rate by chance of lasting, the planned spending among them. */
export function FireChanceTable({ planned, lasted, runs, ratesByChance, currency }: FireChanceTableProps) {
  const t = useTranslations('fire.stress');
  const { formatCurrency, formatPercent } = useNumberFormat();
  const plannedChance = lasted / runs;
  // Highest chance first.
  const rows = [
    {
      ...planned,
      key: 'planned',
      chance: plannedChance,
      label: t('yourPlan', { chance: formatPercent(plannedChance * 100, 1) }),
    },
    ...ratesByChance.map((r) => ({ ...r, key: String(r.chance), label: formatPercent(r.chance * 100, 0) })),
  ].sort((a, b) => b.chance - a.chance);

  return (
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
          {rows.map(({ key, label, rate, spending }) => (
            <tr key={key}>
              <Td>{label}</Td>
              <Td align="right">{rate === null ? t('noRate') : formatPercent(rate * 100, 1)}</Td>
              <Td align="right">{spending === null ? t('noRate') : formatCurrency(spending, currency)}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
