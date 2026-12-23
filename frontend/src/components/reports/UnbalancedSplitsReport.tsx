'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { builtInReportsApi } from '@/lib/built-in-reports';
import type { UnbalancedSplitItem } from '@/types/built-in-reports';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useReportPeriod } from '@/hooks/useReportPeriod';
import { useReportData } from '@/hooks/useReportData';
import { DateRangeSelector } from '@/components/ui/DateRangeSelector';
import { ReportToolbarActions } from '@/components/reports/ReportToolbarActions';
import { ReportError } from '@/components/reports/ReportError';
import { LinkifiedText } from '@/components/ui/LinkifiedText';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { CARD_CLASS, HOVER_ROW_ON_CARD } from '@/components/ui/Card';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { INTERACTIVE_ROW_FOCUS_CLASS, activateOnKey } from '@/components/ui/interactive-row';
import { buildTransactionsHref } from '@/lib/transactions-href';
import { exportToCsv } from '@/lib/csv-export';

/**
 * Split transactions whose lines do not add up to the transaction, which a file
 * import can carry in (the form refuses one). Opens on All Time: the rows to
 * repair are usually old ones. Each amount is in its account's own currency.
 */
export function UnbalancedSplitsReport() {
  const t = useTranslations('reports');
  const router = useRouter();
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const { dateRange, setDateRange, resolvedRange, isValid, periodNav } = useReportPeriod({ defaultRange: 'all' });
  const { start, end } = resolvedRange;

  const { data, isLoading, error, reload } = useReportData(
    () =>
      isValid
        ? builtInReportsApi.getUnbalancedSplits({ startDate: start || undefined, endDate: end, limit: 500 })
        : Promise.resolve(null),
    [isValid, start, end],
  );
  const transactions = data?.transactions ?? [];

  // The row may sit in a closed account, which the register's stored filter hides.
  const open = (tx: UnbalancedSplitItem) =>
    router.push(buildTransactionsHref({ targetTransactionId: tx.id, accountStatus: 'all' }));

  const handleExportCsv = () =>
    exportToCsv(
      'unbalanced-splits',
      [
        t('unbalancedSplits.colDate'),
        t('unbalancedSplits.csvColPayee'),
        t('unbalancedSplits.csvColDescription'),
        t('unbalancedSplits.colAccount'),
        t('unbalancedSplits.csvColCurrency'),
        t('unbalancedSplits.colAmount'),
        t('unbalancedSplits.colSplitTotal'),
        t('unbalancedSplits.colDifference'),
      ],
      transactions.map((tx) => [
        tx.transactionDate,
        tx.payeeName ?? '',
        tx.description ?? '',
        tx.accountName ?? '',
        tx.currencyCode,
        tx.amount,
        tx.splitTotal,
        tx.difference,
      ]),
    );

  return (
    <div className="space-y-6">
      <div className={`${CARD_CLASS} p-4 flex flex-wrap items-center justify-between gap-4`}>
        <DateRangeSelector
          ranges={['1y', 'all']}
          value={dateRange}
          onChange={setDateRange}
          periodNav={periodNav}
        />
        <ReportToolbarActions onExportCsv={handleExportCsv} />
      </div>

      {error ? (
        <ReportError onRetry={reload} />
      ) : isLoading || !data ? (
        <div className={`${CARD_CLASS} p-6`}>
          <Skeleton className="h-64 w-full" />
        </div>
      ) : data.totalCount === 0 ? (
        <div className={`${CARD_CLASS} p-6`}>
          <EmptyState icon={<CheckCircleIcon />} title={t('unbalancedSplits.none')} />
        </div>
      ) : (
        <div className={`${CARD_CLASS} overflow-hidden`}>
          <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              {t('unbalancedSplits.count', { count: data.totalCount })}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('unbalancedSplits.explanation')}</p>
            {data.totalCount > transactions.length && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {t('unbalancedSplits.showingFirst', { shown: transactions.length, total: data.totalCount })}
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <Th>{t('unbalancedSplits.colDate')}</Th>
                  <Th>{t('unbalancedSplits.colPayee')}</Th>
                  <Th>{t('unbalancedSplits.colAccount')}</Th>
                  <Th align="right">{t('unbalancedSplits.colAmount')}</Th>
                  <Th align="right">{t('unbalancedSplits.colSplitTotal')}</Th>
                  <Th align="right">{t('unbalancedSplits.colDifference')}</Th>
                </tr>
              </thead>
              <tbody className={TABLE_BODY_CLASS}>
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    tabIndex={0}
                    className={`cursor-pointer ${HOVER_ROW_ON_CARD} ${INTERACTIVE_ROW_FOCUS_CLASS}`}
                    onClick={() => open(tx)}
                    onKeyDown={activateOnKey(() => open(tx))}
                  >
                    <Td className="whitespace-nowrap">{formatDate(tx.transactionDate)}</Td>
                    <Td>
                      <div className="font-medium">{tx.payeeName || t('unbalancedSplits.unknownPayee')}</div>
                      {tx.description && (
                        <div className="text-gray-500 dark:text-gray-400">
                          <LinkifiedText text={tx.description} />
                        </div>
                      )}
                    </Td>
                    <Td>{tx.accountName}</Td>
                    <Td align="right" className="whitespace-nowrap">{formatCurrency(tx.amount, tx.currencyCode)}</Td>
                    <Td align="right" className="whitespace-nowrap">{formatCurrency(tx.splitTotal, tx.currencyCode)}</Td>
                    <Td align="right" className="whitespace-nowrap font-medium">
                      {formatCurrency(tx.difference, tx.currencyCode)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
