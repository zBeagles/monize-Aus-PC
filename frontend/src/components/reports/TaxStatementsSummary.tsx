'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { TaxStatementTotals } from '@/types/built-in-reports';
import {
  STATEMENT_AMOUNT_FIELDS,
  STATEMENT_RETURN_LABELS,
  fieldName,
  isItemField,
  returnLabel,
  type StatementAmountField,
} from '@/types/investment-tax-statement';

/** The labels a return copies, in return order; the AMIT figures are not on it. */
const RETURN_FIELDS = STATEMENT_AMOUNT_FIELDS.filter((f) => STATEMENT_RETURN_LABELS[f] !== null);

/** Offsets and credits: what reduces the tax, not the income. */
const OFFSET_FIELDS: readonly StatementAmountField[] = [
  'frankingCredits',
  'foreignIncomeTaxOffset',
  'tfnAmountsWithheld',
];

export interface StatementLabelRow {
  field: StatementAmountField;
  code: string;
  nameKey: string;
  amount: number;
}

/**
 * The label totals to copy. A figure that sits at item 11 for a company and at
 * item 13 for a trust is one row for each kind of statement the year holds.
 */
export function statementLabelRows(
  statements: TaxStatementTotals,
  fields: readonly StatementAmountField[] = RETURN_FIELDS,
): StatementLabelRow[] {
  return fields.flatMap((field) => {
    const row = (company: boolean, amount: number): StatementLabelRow => ({
      field,
      code: returnLabel(field, company) ?? '',
      nameKey: fieldName(field, company),
      amount,
    });
    if (!isItemField(field) || statements.companyCount === 0) {
      return [row(false, statements.figures[field])];
    }
    const company = row(true, statements.companyFigures[field]);
    return statements.count > statements.companyCount
      ? [company, row(false, statements.trustFigures[field])]
      : [company];
  });
}

interface TaxStatementsSummaryProps {
  statements: TaxStatementTotals;
  currency: string;
}

/**
 * The year's investment tax statements on the Tax Summary
 * (docs/specs/investment-tax-statements.md section 3): each return label's
 * total, what they add to income, and the offsets. Rendered only when the
 * year has a statement.
 */
export function TaxStatementsSummary({ statements, currency }: TaxStatementsSummaryProps) {
  const t = useTranslations('reports');
  const tf = useTranslations('taxes.statements');
  const { formatCurrency } = useNumberFormat();
  const row = ({ code, nameKey, amount }: StatementLabelRow) => (
    <div key={code} className="px-6 py-2 flex items-center justify-between">
      <span className="text-gray-900 dark:text-gray-100">
        {t('taxSummary.statementsLabel', { code, label: tf(`fields.${nameKey}`) })}
      </span>
      <span className="font-medium text-gray-700 dark:text-gray-300">{formatCurrency(amount, currency)}</span>
    </div>
  );

  return (
    <div className={`${CARD_CLASS} overflow-hidden`}>
      <div className="px-6 py-4 bg-indigo-50 dark:bg-indigo-900/20 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-indigo-700 dark:text-indigo-300">
          {t('taxSummary.statementsTitle')}
        </h3>
        <Link
          href="/taxes/investment-tax-statements"
          className="text-sm text-blue-600 hover:underline dark:text-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          {t('taxSummary.statementsManage')}
        </Link>
      </div>
      <p className="px-6 pt-3 text-sm text-gray-600 dark:text-gray-400">{t('taxSummary.statementsHelp')}</p>
      {!statements.complete && (
        <p className="px-6 pt-2 text-sm text-amber-700 dark:text-amber-300" role="status">
          {t('taxSummary.statementsIncomplete', { currency })}
        </p>
      )}
      <div className={`${TABLE_BODY_CLASS} mt-2`}>{statementLabelRows(statements).map(row)}</div>
      <div className="px-6 py-3 bg-gray-50 dark:bg-gray-900/50 flex items-center justify-between font-semibold">
        <span className="text-gray-900 dark:text-gray-100">{t('taxSummary.statementsAssessable')}</span>
        <span className="text-green-600 dark:text-green-400">
          {formatCurrency(statements.knownAssessableIncome, currency)}
        </span>
      </div>
      <h4 className="px-6 pt-4 text-sm font-medium text-gray-700 dark:text-gray-300">
        {t('taxSummary.statementsOffsets')}
      </h4>
      <div className={`${TABLE_BODY_CLASS} pb-2`}>{statementLabelRows(statements, OFFSET_FIELDS).map(row)}</div>
    </div>
  );
}
