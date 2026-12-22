'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { builtInReportsApi } from '@/lib/built-in-reports';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { exportToCsv } from '@/lib/csv-export';
import { ReportToolbarActions } from '@/components/reports/ReportToolbarActions';
import { useReportData } from '@/hooks/useReportData';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { ReportError } from '@/components/reports/ReportError';
import { PartialTotal } from '@/components/ui/PartialTotal';
import { TaxStatementsSummary } from '@/components/reports/TaxStatementsSummary';
import { STATEMENT_AMOUNT_FIELDS, STATEMENT_RETURN_LABELS } from '@/types/investment-tax-statement';
import { isComplete, reportTotal } from '@/lib/currency-total';
import { CARD_CLASS } from '@/components/ui/Card';
import { usePreferencesStore } from '@/store/preferencesStore';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers';
import {
  financialYearOf,
  isCalendarFinancialYear,
  normalizeFinancialYearStartMonth,
} from '@/lib/financial-year';

export function TaxSummaryReport() {
  const t = useTranslations('reports');
  const tCommon = useTranslations('common');
  const tStatements = useTranslations('taxes.statements');
  const { formatCurrency, defaultCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const today = useFinancialToday();
  // The financial year opens on the user's chosen month and is named by the
  // calendar year it ends in (FY2026 with July is 1 Jul 2025 to 30 Jun 2026).
  const storedStartMonth = usePreferencesStore((s) => s.preferences?.financialYearStartMonth);
  const startMonth = normalizeFinancialYearStartMonth(storedStartMonth);
  const currentYear = financialYearOf(today, startMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const yearLabel = (year: number) =>
    isCalendarFinancialYear(startMonth)
      ? String(year)
      : t('taxSummary.financialYearOption', { year });

  const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

  // One person's figures (docs/specs/household-members.md section 3): empty
  // means everyone. The picker appears once the household has people.
  const { members } = useHouseholdMembers();
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;
  const memberId = selectedMember?.id ?? null;

  const { data: taxData, isLoading, error, reload } = useReportData(
    () => builtInReportsApi.getTaxSummary(selectedYear, memberId),
    [selectedYear, memberId],
  );
  // A file names whose figures it holds.
  const fileLabel = selectedMember
    ? `${yearLabel(selectedYear)}-${selectedMember.name}`
    : yearLabel(selectedYear);

  if (error) {
    return <ReportError onRetry={reload} />;
  }

  if (isLoading) {
    return (
      <div className={`${CARD_CLASS} p-6`}>
        <div className="space-y-4">
          <Skeleton className="h-8 w-1/3" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  const incomeBySource = taxData?.incomeBySource ?? [];
  const deductibleExpenses = taxData?.deductibleExpenses ?? [];
  const nonDeductibleExpenses = taxData?.nonDeductibleExpenses ?? [];
  const allExpenses = taxData?.allExpenses ?? [];
  // Holdings counted by their year-end tax statement instead of their recorded
  // distributions (docs/specs/investment-tax-statements.md).
  const statements = taxData?.taxStatements && taxData.taxStatements.count > 0 ? taxData.taxStatements : null;
  // The server withholds a total (`null`) when a row could not be converted and
  // sends the part that did as `known*`. What is shown is that part, marked as a
  // subtotal -- never the smaller figure under a caption saying "Total", and
  // never a null drawn as 0.
  const totals = taxData?.totals ?? {
    income: 0,
    expenses: 0,
    deductible: 0,
    nonDeductible: 0,
    knownIncome: 0,
    knownExpenses: 0,
    knownDeductible: 0,
    knownNonDeductible: 0,
  };
  const income = reportTotal(totals.income ?? totals.knownIncome, totals.income === null ? taxData : null);
  const expenses = reportTotal(totals.expenses ?? totals.knownExpenses, totals.expenses === null ? taxData : null);
  const deductible = reportTotal(totals.deductible ?? totals.knownDeductible, totals.deductible === null ? taxData : null);
  const nonDeductible = reportTotal(
    totals.nonDeductible ?? totals.knownNonDeductible,
    totals.nonDeductible === null ? taxData : null,
  );
  const reportingCurrency = taxData?.currency ?? defaultCurrency;
  // A figure in a file has no tooltip, so the label itself carries the marker.
  const marker = (total: typeof income) => (isComplete(total) ? '' : ' *');
  const exportLabel = (label: string, total: typeof income) =>
    isComplete(total) ? label : `${label} ${tCommon('partialTotal.srSuffix')}`;

  const getExportData = () => {
    const headers = [
      t('taxSummary.csvColSection'),
      t('taxSummary.csvColCategory'),
      t('taxSummary.csvColAmount'),
    ];
    const rows: (string | number)[][] = [];
    for (const item of incomeBySource) {
      rows.push([t('taxSummary.csvSectionIncome'), item.name, item.total]);
    }
    for (const item of deductibleExpenses) {
      rows.push([t('taxSummary.csvSectionDeductions'), item.name, item.total]);
    }
    for (const item of nonDeductibleExpenses) {
      rows.push([t('taxSummary.csvSectionNonDeductible'), item.name, item.total]);
    }
    for (const item of allExpenses) {
      rows.push([t('taxSummary.csvSectionExpenses'), item.name, item.total]);
    }
    if (statements) {
      for (const field of STATEMENT_AMOUNT_FIELDS) {
        const code = STATEMENT_RETURN_LABELS[field];
        if (code === null) continue;
        rows.push([
          t('taxSummary.csvSectionStatements'),
          t('taxSummary.statementsLabel', { code, label: tStatements(`fields.${field}`) }),
          statements.figures[field],
        ]);
      }
    }
    return { headers, rows };
  };

  const handleExportCsv = () => {
    const { headers, rows } = getExportData();
    rows.push([t('taxSummary.csvSectionTotals'), exportLabel(t('taxSummary.csvTotalIncome'), income), income.value]);
    rows.push([t('taxSummary.csvSectionTotals'), exportLabel(t('taxSummary.csvTotalExpenses'), expenses), expenses.value]);
    rows.push([t('taxSummary.csvSectionTotals'), exportLabel(t('taxSummary.csvTotalDeductions'), deductible), deductible.value]);
    rows.push([t('taxSummary.csvSectionTotals'), exportLabel(t('taxSummary.csvTotalNonDeductible'), nonDeductible), nonDeductible.value]);
    exportToCsv(`tax-summary-${fileLabel}`, headers, rows);
  };

  const handleExportPdf = async () => {
    const { exportToPdf } = await import('@/lib/pdf-export');
    const { headers, rows } = getExportData();
    const totalRow: (string | number)[] = [t('taxSummary.csvSectionTotals'), t('taxSummary.pdfTotalsLabel'), `${formatCurrency(income.value)}${marker(income)} / ${formatCurrency(expenses.value)}${marker(expenses)} / ${formatCurrency(deductible.value)}${marker(deductible)}`];
    await exportToPdf({
      title: selectedMember
        ? t('taxSummary.pdfTitleForPerson', { year: yearLabel(selectedYear), name: selectedMember.name })
        : t('taxSummary.pdfTitlePrefix') + yearLabel(selectedYear),
      subtitle: t('taxSummary.pdfIncomeExpensesDeductions', { income: `${formatCurrency(income.value)}${marker(income)}`, expenses: `${formatCurrency(expenses.value)}${marker(expenses)}`, deductions: `${formatCurrency(deductible.value)}${marker(deductible)}` }),
      tableData: { headers, rows, totalRow },
      filename: `tax-summary-${fileLabel}`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Year Selector */}
      <div className={`${CARD_CLASS} p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap">
              {t('taxSummary.taxYear')}
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-md border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
            >
              {years.map((year) => (
                <option key={year} value={year}>{yearLabel(year)}</option>
              ))}
            </select>
            {members.length > 0 && (
              <>
                <label
                  htmlFor="tax-summary-person"
                  className="text-sm font-medium text-gray-700 dark:text-gray-300 whitespace-nowrap"
                >
                  {t('taxSummary.person')}
                </label>
                <select
                  id="tax-summary-person"
                  value={memberId ?? ''}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="rounded-md border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
                >
                  <option value="">{t('taxSummary.everyone')}</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </>
            )}
            {taxData?.startDate && taxData?.endDate && (
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {t('taxSummary.periodRange', {
                  start: formatDate(taxData.startDate),
                  end: formatDate(taxData.endDate),
                })}
              </span>
            )}
          </div>
          <ReportToolbarActions onExportCsv={handleExportCsv} onExportPdf={handleExportPdf} />
        </div>
        {selectedMember && taxData?.householdMemberId === selectedMember.id && (
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            {t('taxSummary.personScope', {
              name: selectedMember.name,
              count: taxData.jointSplitBetween ?? members.length,
            })}
          </p>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`${CARD_CLASS} ui-rep-tile p-6`}>
          <div className="text-sm text-gray-500 dark:text-gray-400">{t('taxSummary.totalIncome')}</div>
          <div className="text-2xl font-bold text-green-600 dark:text-green-400">
            <PartialTotal total={income} displayCurrency={reportingCurrency}>{formatCurrency(income.value)}</PartialTotal>
          </div>
        </div>
        <div className={`${CARD_CLASS} ui-rep-tile p-6`}>
          <div className="text-sm text-gray-500 dark:text-gray-400">{t('taxSummary.totalExpenses')}</div>
          <div className="text-2xl font-bold text-red-600 dark:text-red-400">
            <PartialTotal total={expenses} displayCurrency={reportingCurrency}>{formatCurrency(expenses.value)}</PartialTotal>
          </div>
        </div>
        <div className={`${CARD_CLASS} ui-rep-tile p-6`}>
          <div className="text-sm text-gray-500 dark:text-gray-400">{t('taxSummary.potentialDeductions')}</div>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
            <PartialTotal total={deductible} displayCurrency={reportingCurrency}>{formatCurrency(deductible.value)}</PartialTotal>
          </div>
        </div>
      </div>

      {/* Notice */}
      <div className="ui-rep-tile bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
        <div className="flex gap-3">
          <svg className="h-5 w-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <div className="text-sm text-amber-800 dark:text-amber-200">
            <p className="font-medium">{t('taxSummary.forReferenceOnly')}</p>
            <p className="mt-1">
              {t('taxSummary.forReferenceOnlyDesc')}
            </p>
          </div>
        </div>
      </div>

      {/* Income Breakdown */}
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <div className="px-6 py-4 bg-green-50 dark:bg-green-900/20 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-semibold text-green-700 dark:text-green-300">
            {t('taxSummary.incomeBySource')}
          </h3>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-gray-700">
          {incomeBySource.length === 0 && !statements ? (
            <p className="px-6 py-4 text-gray-500 dark:text-gray-400">{t('taxSummary.noIncome', { year: yearLabel(selectedYear) })}</p>
          ) : (
            incomeBySource.map((item, index) => (
              <div key={index} className="px-6 py-3 flex items-center justify-between">
                <span className="text-gray-900 dark:text-gray-100">{item.name}</span>
                <span className="font-medium text-green-600 dark:text-green-400">
                  {formatCurrency(item.total)}
                </span>
              </div>
            ))
          )}
          {statements && (
            <div className="px-6 py-3 flex items-center justify-between">
              <span className="text-gray-900 dark:text-gray-100">
                {t('taxSummary.statementsIncomeRow', { count: statements.count })}
              </span>
              <span className="font-medium text-green-600 dark:text-green-400">
                {formatCurrency(statements.knownAssessableIncome)}
              </span>
            </div>
          )}
        </div>
        {(incomeBySource.length > 0 || statements) && (
          <div className="px-6 py-3 bg-gray-50 dark:bg-gray-900/50 flex items-center justify-between font-semibold">
            <span className="text-gray-900 dark:text-gray-100">{t('taxSummary.totalIncomeLabel')}</span>
            <span className="text-green-600 dark:text-green-400">
              <PartialTotal total={income} displayCurrency={reportingCurrency}>{formatCurrency(income.value)}</PartialTotal>
            </span>
          </div>
        )}
      </div>

      {statements && <TaxStatementsSummary statements={statements} currency={reportingCurrency} />}

      {/* Potential Deductions */}
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <div className="px-6 py-4 bg-blue-50 dark:bg-blue-900/20 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-semibold text-blue-700 dark:text-blue-300">
            {t('taxSummary.potentiallyDeductible')}
          </h3>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-gray-700">
          {deductibleExpenses.length === 0 ? (
            <p className="px-6 py-4 text-gray-500 dark:text-gray-400">
              {t('taxSummary.noDeductible')}
            </p>
          ) : (
            deductibleExpenses.map((item, index) => (
              <div key={index} className="px-6 py-3 flex items-center justify-between">
                <span className="text-gray-900 dark:text-gray-100">{item.name}</span>
                <span className="font-medium text-blue-600 dark:text-blue-400">
                  {formatCurrency(item.total)}
                </span>
              </div>
            ))
          )}
        </div>
        {deductibleExpenses.length > 0 && (
          <div className="px-6 py-3 bg-gray-50 dark:bg-gray-900/50 flex items-center justify-between font-semibold">
            <span className="text-gray-900 dark:text-gray-100">{t('taxSummary.totalPotentialDeductions')}</span>
            <span className="text-blue-600 dark:text-blue-400">
              <PartialTotal total={deductible} displayCurrency={reportingCurrency}>{formatCurrency(deductible.value)}</PartialTotal>
            </span>
          </div>
        )}
      </div>

      {/* Counted, non-deductible expenses */}
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <div className="px-6 py-4 bg-amber-50 dark:bg-amber-900/20 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-semibold text-amber-700 dark:text-amber-300">
            {t('taxSummary.nonDeductibleExpenses')}
          </h3>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-gray-700">
          {nonDeductibleExpenses.length === 0 ? (
            <p className="px-6 py-4 text-gray-500 dark:text-gray-400">
              {t('taxSummary.noNonDeductible')}
            </p>
          ) : (
            nonDeductibleExpenses.map((item, index) => (
              <div key={index} className="px-6 py-3 flex items-center justify-between">
                <span className="text-gray-900 dark:text-gray-100">{item.name}</span>
                <span className="font-medium text-amber-600 dark:text-amber-400">
                  {formatCurrency(item.total)}
                </span>
              </div>
            ))
          )}
        </div>
        {nonDeductibleExpenses.length > 0 && (
          <div className="px-6 py-3 bg-gray-50 dark:bg-gray-900/50 flex items-center justify-between font-semibold">
            <span className="text-gray-900 dark:text-gray-100">{t('taxSummary.totalNonDeductible')}</span>
            <span className="text-amber-600 dark:text-amber-400">
              <PartialTotal total={nonDeductible} displayCurrency={reportingCurrency}>{formatCurrency(nonDeductible.value)}</PartialTotal>
            </span>
          </div>
        )}
      </div>

      {/* All Expenses by Category */}
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <div className="px-6 py-4 bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300">
            {t('taxSummary.allExpensesByCategory')}
          </h3>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-gray-700 max-h-96 overflow-y-auto">
          {allExpenses.map((item, index) => (
            <div key={index} className="px-6 py-3 flex items-center justify-between">
              <span className="text-gray-900 dark:text-gray-100">{item.name}</span>
              <span className="font-medium text-gray-600 dark:text-gray-400">
                {formatCurrency(item.total)}
              </span>
            </div>
          ))}
        </div>
        <div className="px-6 py-3 bg-gray-50 dark:bg-gray-900/50 flex items-center justify-between font-semibold border-t border-gray-200 dark:border-gray-700">
          <span className="text-gray-900 dark:text-gray-100">{t('taxSummary.totalExpensesLabel')}</span>
          <span className="text-red-600 dark:text-red-400">
            <PartialTotal total={expenses} displayCurrency={reportingCurrency}>{formatCurrency(expenses.value)}</PartialTotal>
          </span>
        </div>
      </div>
    </div>
  );
}
