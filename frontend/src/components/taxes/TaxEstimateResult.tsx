'use client';

import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { TaxEstimateStatements } from '@/components/taxes/TaxEstimateStatements';
import { TaxEstimateTransactions } from '@/components/taxes/TaxEstimateTransactions';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type {
  TaxEstimate,
  TaxEstimateDivision293,
  TaxEstimateLines,
} from '@/types/tax-estimate';

type LineKey = keyof TaxEstimateLines;

/** Each block ends with its total, shown even when zero; other zero lines are left out. */
const SECTIONS: { key: 'income' | 'tax' | 'paid'; lines: LineKey[]; total: LineKey }[] = [
  {
    key: 'income',
    lines: [
      'categoryIncome',
      'statementIncome',
      'otherIncome',
      'netCapitalGain',
      'income',
      'recordedDeductions',
      'otherDeductions',
      'standardDeductionTopUp',
    ],
    total: 'taxableIncome',
  },
  {
    key: 'tax',
    lines: [
      'incomeTax',
      'lowIncomeOffset',
      'medicareLevy',
      'medicareSurcharge',
      'otherLevies',
      'foreignTaxOffset',
      'studyLoanRepayment',
    ],
    total: 'totalTax',
  },
  {
    key: 'paid',
    lines: ['taxWithheld', 'tfnWithheld', 'paygInstalments', 'frankingCredits'],
    total: 'totalPaid',
  },
];

/** Lines that come off the figure above them, shown with a minus sign. */
const SUBTRACTED: ReadonlySet<LineKey> = new Set([
  'recordedDeductions',
  'otherDeductions',
  'standardDeductionTopUp',
  'lowIncomeOffset',
  'foreignTaxOffset',
]);

/**
 * Below this, no capped contribution can reach the 250,000 threshold in an
 * ordinary year, so unknown contributions are not worth raising.
 */
const DIVISION_293_PROMPT_ABOVE = 200_000;
const DIVISION_293_THRESHOLD = 250_000;

function Division293({
  result,
  money,
}: {
  result: TaxEstimateDivision293;
  money: (value: number) => string;
}) {
  const t = useTranslations('taxes.estimate.division293');
  if (result.tax === 0) return null;
  // With a recorded total the test is exact; without one, only a high income
  // is worth raising.
  const mayApply =
    result.recorded === null
      ? result.income > DIVISION_293_PROMPT_ABOVE
      : result.income + result.recorded > DIVISION_293_THRESHOLD;
  if (result.tax === null && !mayApply) return null;
  return (
    <div className={`${CARD_CLASS} p-6`}>
      <div className="flex items-center justify-between gap-4 font-semibold text-gray-900 dark:text-gray-100">
        <h2>{t('heading')}</h2>
        {result.tax !== null && <span className="tabular-nums">{money(result.tax)}</span>}
      </div>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        {result.tax === null || result.contributions === null
          ? t(result.recorded === null ? 'unknown' : 'overCap')
          : t('explanation', {
              income: money(result.income),
              contributions: money(result.contributions),
            })}
      </p>
    </div>
  );
}

export function TaxEstimateResult({ result }: { result: TaxEstimate }) {
  const t = useTranslations('taxes.estimate');
  const { formatCurrency } = useNumberFormat();
  const { estimate, projection, unavailable } = result;
  const [paidCollapsed, setPaidCollapsed] = useLocalStorage<boolean>(
    'taxes.estimate.paidSectionCollapsed',
    false,
  );
  const money = (value: number) => formatCurrency(value, 'AUD');

  if (!estimate) {
    return (
      <div className={`${CARD_CLASS} p-6`} role="status">
        <p className="font-medium text-gray-900 dark:text-gray-100">{t('unavailable.title')}</p>
        {unavailable && (
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {t(`unavailable.${unavailable.status}`, {
              currencies: unavailable.currencies.join(', '),
              year: result.financialYear,
            })}
          </p>
        )}
      </div>
    );
  }

  const owes = estimate.balance > 0;
  // A study loan the year's rules leave out makes this a partial figure.
  const omitsStudyLoan = !result.studyLoanIncluded && result.inputs.studyLoan;
  return (
    <div className="space-y-4">
      <div className={`${CARD_CLASS} p-6`} role="status">
        <div className="text-sm text-gray-500 dark:text-gray-400">
          {omitsStudyLoan
            ? t(owes ? 'result.billBeforeStudyLoan' : 'result.refundBeforeStudyLoan')
            : owes ? t('result.bill') : estimate.balance < 0 ? t('result.refund') : t('result.square')}
        </div>
        <div
          className={`text-3xl font-bold ${
            owes ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'
          }`}
        >
          {money(Math.abs(estimate.balance))}
        </div>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {projection
            ? t('result.projected', {
                elapsed: projection.daysElapsed,
                total: projection.daysInYear,
              })
            : t('result.recorded')}
        </p>
      </div>

      {SECTIONS.map((section) => (
        <Fragment key={section.key}>
        <div className={`${CARD_CLASS} overflow-hidden`}>
          <h2 className="border-b border-gray-200 dark:border-gray-700 text-lg font-semibold text-gray-900 dark:text-gray-100">
            {section.key === 'paid' ? (
              <button
                type="button"
                onClick={() => setPaidCollapsed(!paidCollapsed)}
                aria-expanded={!paidCollapsed}
                className="flex w-full items-center justify-between gap-4 px-6 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
              >
                <span>{t('result.sections.paid')}</span>
                <span className="inline-flex items-center gap-2">
                  {paidCollapsed && (
                    <span className="tabular-nums">{money(estimate[section.total])}</span>
                  )}
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={`h-5 w-5 transition-transform motion-reduce:transition-none ${paidCollapsed ? '' : 'rotate-180'}`}
                  />
                </span>
              </button>
            ) : (
              <span className="block px-6 py-3">{t(`result.sections.${section.key}`)}</span>
            )}
          </h2>
          <dl className={TABLE_BODY_CLASS} hidden={section.key === 'paid' && paidCollapsed}>
            {[...section.lines.filter((line) => estimate[line] !== 0), section.total].map((line) => (
              <div
                key={line}
                className={`px-6 py-2 flex items-center justify-between gap-4 ${
                  line === section.total ? 'font-semibold bg-gray-50 dark:bg-gray-900/50' : ''
                }`}
              >
                <dt className="text-gray-900 dark:text-gray-100">{t(`result.lines.${line}`)}</dt>
                <dd className="text-gray-900 dark:text-gray-100 tabular-nums">
                  {money(SUBTRACTED.has(line) ? -estimate[line] : estimate[line])}
                </dd>
              </div>
            ))}
          </dl>
          {section.key === 'tax' && (
            <p className="px-6 py-3 border-t border-gray-200 dark:border-gray-700 text-sm text-gray-600 dark:text-gray-400">
              {result.rates
                ? t('result.medicareAssessed', {
                    income: money(estimate.taxableIncome),
                    threshold: money(result.rates.medicareLowerThreshold),
                  })
                : null}
            </p>
          )}
        </div>
        {section.key === 'income' && (
          <>
            <TaxEstimateTransactions table="income" rows={result.incomeTransactions} />
            <TaxEstimateStatements rows={result.statements} />
          </>
        )}
        {section.key === 'paid' && (
          <TaxEstimateTransactions table="paid" rows={result.taxPaidTransactions} />
        )}
        </Fragment>
      ))}

      {result.division293 && <Division293 result={result.division293} money={money} />}

      {omitsStudyLoan && (
        <p className="text-sm text-amber-700 dark:text-amber-300">{t('result.studyLoanNotIncluded')}</p>
      )}
      <p className="text-sm text-gray-500 dark:text-gray-400">{t('result.notModelled')}</p>
    </div>
  );
}
