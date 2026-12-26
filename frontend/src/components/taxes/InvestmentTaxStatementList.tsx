'use client';

import { useTranslations } from 'next-intl';
import { PencilIcon, TrashIcon } from '@heroicons/react/24/outline';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { moneyDecimalsForCurrency, roundMoney } from '@/lib/format';
import type { InvestmentTaxStatement } from '@/types/investment-tax-statement';

interface InvestmentTaxStatementListProps {
  statements: InvestmentTaxStatement[];
  onEdit: (statement: InvestmentTaxStatement) => void;
  onDelete: (statement: InvestmentTaxStatement) => void;
}

/**
 * A year's statements as rows: the holding, the figures most returns use, and
 * the AMIT cost base adjustment as one net figure (an increase is positive).
 * That net is also a "Cost Base Adjustment" row in the holding's register on
 * the year's last day. A holding that also has a return of capital that year
 * is flagged, because the AMIT excess already includes it.
 */
export function InvestmentTaxStatementList({ statements, onEdit, onDelete }: InvestmentTaxStatementListProps) {
  const t = useTranslations('taxes.statements');
  const tc = useTranslations('common');
  const { formatCurrency } = useNumberFormat();

  return (
    <div className="overflow-x-auto">
      <table className={TABLE_CLASS}>
        <thead>
          <tr>
            <Th>{t('list.holding')}</Th>
            <Th align="right">{t('list.frankedDistributions')}</Th>
            <Th align="right">{t('list.frankingCredits')}</Th>
            <Th align="right">{t('list.otherIncome')}</Th>
            <Th align="right">{t('list.netCapitalGain')}</Th>
            <Th align="right">{t('list.foreignIncome')}</Th>
            <Th align="right">{t('list.costBaseChange')}</Th>
            <Th align="right">{t('list.actions')}</Th>
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {statements.map((s) => {
            const label = t('list.holdingName', { symbol: s.securitySymbol, account: s.accountName });
            return (
              <tr key={s.id}>
                <Td>
                  <span className="font-medium">{s.securitySymbol}</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">{s.accountName}</span>
                  {s.companyDividend && (
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{t('form.companyStatement')}</span>
                  )}
                  {s.returnOfCapitalInYear && s.amitCostBaseDecrease > 0 && (
                    <span className="block text-xs text-amber-700 dark:text-amber-400">
                      {t('list.returnOfCapitalWarning')}
                    </span>
                  )}
                </Td>
                <Td align="right">{formatCurrency(s.frankedDistributions, s.currencyCode)}</Td>
                <Td align="right">{formatCurrency(s.frankingCredits, s.currencyCode)}</Td>
                <Td align="right">{formatCurrency(s.nonPrimaryProductionIncome, s.currencyCode)}</Td>
                <Td align="right">{formatCurrency(s.netCapitalGain, s.currencyCode)}</Td>
                <Td align="right">{formatCurrency(s.assessableForeignIncome, s.currencyCode)}</Td>
                <Td align="right">
                  {formatCurrency(
                    roundMoney(s.amitCostBaseIncrease - s.amitCostBaseDecrease, moneyDecimalsForCurrency(s.currencyCode)),
                    s.currencyCode,
                  )}
                </Td>
                <Td align="right">
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onEdit(s)}
                      aria-label={`${tc('edit')} ${label}`}
                      className="p-1 rounded text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <PencilIcon className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(s)}
                      aria-label={`${tc('delete')} ${label}`}
                      className="p-1 rounded text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 focus-visible:ring-2 focus-visible:ring-red-500"
                    >
                      <TrashIcon className="h-5 w-5" />
                    </button>
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
