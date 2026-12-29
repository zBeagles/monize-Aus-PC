'use client';

import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { CollapsibleSummary } from '@/components/ui/CollapsibleSummary';
import { LinkifiedText } from '@/components/ui/LinkifiedText';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { TaxIncomeTransaction } from '@/types/tax-estimate';

const COLLAPSED_KEY = 'taxes.estimate.transactionsCollapsed';

/** Every row behind the taxable income, folded until the reader opens it. */
export function TaxEstimateTransactions({ rows }: { rows: TaxIncomeTransaction[] }) {
  const t = useTranslations('taxes.estimate.result.transactions');
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const [collapsed, setCollapsed] = useLocalStorage<boolean>(COLLAPSED_KEY, true);

  return (
    <CollapsibleSummary
      title={t('title', { count: rows.length })}
      showLabel={t('show')}
      hideLabel={t('hide')}
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <p className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
          {rows.length === 0 ? t('empty') : t('note')}
        </p>
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <Th>{t('date')}</Th>
                  <Th>{t('payee')}</Th>
                  <Th>{t('category')}</Th>
                  <Th>{t('type')}</Th>
                  <Th align="right">{t('amount')}</Th>
                </tr>
              </thead>
              <tbody className={TABLE_BODY_CLASS}>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <Td className="whitespace-nowrap">{formatDate(row.date)}</Td>
                    <Td>
                      {row.payee}
                      {row.description && (
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          <LinkifiedText text={row.description} />
                        </span>
                      )}
                    </Td>
                    <Td>{row.categoryName}</Td>
                    <Td>{t(row.kind)}</Td>
                    <Td align="right" className="tabular-nums whitespace-nowrap">
                      {formatCurrency(row.amount, 'AUD')}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </CollapsibleSummary>
  );
}
