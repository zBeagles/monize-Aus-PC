'use client';

import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Select';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { CGT_SALE_METHODS } from '@/types/capital-gains';
import type { CapitalGainsDisposal, CgtSaleMethod } from '@/types/capital-gains';

interface CapitalGainsDisposalsProps {
  disposals: CapitalGainsDisposal[];
  isSaving: boolean;
  onMethodChange: (transactionId: string, method: CgtSaleMethod) => void;
}

/** Each sale, with the parcels it was matched to underneath. */
export function CapitalGainsDisposals({ disposals, isSaving, onMethodChange }: CapitalGainsDisposalsProps) {
  const t = useTranslations('taxes.capitalGains');
  const tc = useTranslations('common');
  const { formatCurrency, formatShareQuantity } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const money = (value: number | null) =>
    value === null ? tc('unknownAmount.marker') : formatCurrency(value, 'AUD');

  return (
    <div className="overflow-x-auto">
      <table className={TABLE_CLASS}>
        <thead>
          <tr>
            <Th>{t('table.sale')}</Th>
            <Th>{t('table.bought')}</Th>
            <Th align="right">{t('table.units')}</Th>
            <Th align="right">{t('table.proceeds')}</Th>
            <Th align="right">{t('table.cost')}</Th>
            <Th align="right">{t('table.gain')}</Th>
            <Th>{t('table.discount')}</Th>
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {disposals.map((d) => {
            const holding = d.symbol ?? d.securityName ?? '';
            return (
              <Fragment key={d.transactionId}>
                <tr className="bg-gray-50 dark:bg-gray-900/50 font-medium">
                  <Td>
                    <span>{t('table.saleName', { holding, date: formatDate(d.date) })}</span>
                    <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">
                      {d.share < 1 ? t('table.jointShare', { account: d.accountName ?? '' }) : d.accountName}
                    </span>
                  </Td>
                  <Td>
                    {d.method === null ? (
                      <span className="text-xs font-normal">{t(`table.${d.kind === 'ownerChange' ? 'ownerChange' : 'costBase'}`)}</span>
                    ) : (
                      <Select
                        id={`cgt-method-${d.transactionId}`}
                        aria-label={t('table.methodLabel', { holding, date: formatDate(d.date) })}
                        options={CGT_SALE_METHODS.map((m) => ({ value: m, label: t(`methods.${m}`) }))}
                        value={d.method}
                        disabled={isSaving}
                        onChange={(e) => onMethodChange(d.transactionId, e.target.value as CgtSaleMethod)}
                      />
                    )}
                  </Td>
                  <Td align="right">{formatShareQuantity(d.quantity)}</Td>
                  <Td align="right">{money(d.proceeds)}</Td>
                  <Td align="right">{money(d.cost)}</Td>
                  <Td align="right">{money(d.gain)}</Td>
                  <Td />
                </tr>
                {d.parcels.map((p, i) => (
                  <tr key={`${d.transactionId}:${i}`}>
                    <Td />
                    <Td>
                      {p.acquiredOn === null ? t('table.dateUnknown') : formatDate(p.acquiredOn)}
                      {p.period && (
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          {t(`table.${p.period}`)}
                        </span>
                      )}
                    </Td>
                    <Td align="right">{formatShareQuantity(p.quantity)}</Td>
                    <Td align="right">{money(p.proceeds)}</Td>
                    <Td align="right">{money(p.cost)}</Td>
                    <Td align="right">{money(p.gain)}</Td>
                    <Td>
                      {p.gain !== null && p.gain > 0 && p.period !== 'afterReform' && (
                        <Badge variant={p.discountable ? 'green' : 'gray'}>
                          {p.discountable ? t('table.discountYes') : t('table.discountNo')}
                        </Badge>
                      )}
                    </Td>
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
