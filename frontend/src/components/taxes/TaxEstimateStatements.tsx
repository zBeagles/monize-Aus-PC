'use client';

import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { CollapsibleSummary } from '@/components/ui/CollapsibleSummary';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { sumMoney } from '@/lib/format';
import {
  STATEMENT_AMOUNT_FIELDS,
  fieldName,
  returnLabel,
  type StatementAmountField,
} from '@/types/investment-tax-statement';
import type { TaxStatementRow } from '@/types/tax-estimate';

/** Each counted tax statement's figures, folded until the reader opens it. */
export function TaxEstimateStatements({ rows }: { rows: TaxStatementRow[] }) {
  const t = useTranslations('taxes.estimate.result.statementRows');
  const tf = useTranslations('taxes.statements.fields');
  const { formatCurrency } = useNumberFormat();
  const [collapsed, setCollapsed] = useLocalStorage<boolean>(
    'taxes.estimate.statementsCollapsed',
    true,
  );
  if (rows.length === 0) return null;

  // A column only where some statement has an amount for it.
  const fields = STATEMENT_AMOUNT_FIELDS.filter((field) =>
    rows.some((row) => row.amounts[field] !== 0),
  );
  // A company's figure sits at another label than a trust's.
  const heading = (field: StatementAmountField) => {
    const kinds = [...new Set(rows.map((row) => row.companyDividend))].sort();
    const codes = [...new Set(kinds.map((company) => returnLabel(field, company)))];
    const names = [...new Set(kinds.map((company) => tf(fieldName(field, company))))];
    return `${codes.filter(Boolean).join(' / ')} ${names.join(' / ')}`.trim();
  };
  const money = (value: number) => formatCurrency(value, 'AUD');

  return (
    <CollapsibleSummary
      title={t('title', { count: rows.length })}
      showLabel={t('show')}
      hideLabel={t('hide')}
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <p className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{t('note')}</p>
        <div className="overflow-x-auto">
          <table className={TABLE_CLASS}>
            <thead>
              <tr>
                <Th>{t('holding')}</Th>
                {fields.map((field) => (
                  <Th key={field} align="right">
                    {heading(field)}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody className={TABLE_BODY_CLASS}>
              {rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    {row.security}
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {row.account}
                    </span>
                  </Td>
                  {fields.map((field) => (
                    <Td key={field} align="right" className="tabular-nums whitespace-nowrap">
                      {money(row.amounts[field])}
                    </Td>
                  ))}
                </tr>
              ))}
              <tr className="font-semibold bg-gray-50 dark:bg-gray-900/50">
                <Td>{t('total')}</Td>
                {fields.map((field) => (
                  <Td key={field} align="right" className="tabular-nums whitespace-nowrap">
                    {money(sumMoney(rows.map((row) => row.amounts[field])))}
                  </Td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </CollapsibleSummary>
  );
}
