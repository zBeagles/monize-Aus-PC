'use client';

import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { SuperFundGroup, SuperFundYear } from '@/types/superannuation';

interface SuperannuationBalancesTableProps {
  funds: SuperFundYear[];
  groups: SuperFundGroup[];
  ownerNames?: ReadonlyMap<string, string>;
}

/**
 * Balances and earnings by fund (docs/specs/superannuation.md 5d): a stated
 * balance, or a unit-tracked investment's market value. Every figure is the
 * server's.
 */
export function SuperannuationBalancesTable({ funds, groups, ownerNames }: SuperannuationBalancesTableProps) {
  const t = useTranslations('taxes.superannuation');
  const { formatCurrency, formatSignedPercent } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const byId = new Map(funds.map((f) => [f.fundId, f]));
  const money = (value: number | null, currency: string | null) =>
    value === null || currency === null ? '—' : formatCurrency(value, currency);

  return (
    <section className={`${CARD_CLASS} overflow-x-auto`}>
      <h2 className="px-4 pt-4 text-lg font-semibold text-gray-900 dark:text-gray-100">{t('balances.title')}</h2>
      <table className={TABLE_CLASS}>
        <thead>
          <tr>
            <Th>{t('balances.investment')}</Th>
            <Th align="right">{t('balances.opening')}</Th>
            <Th align="right">{t('balances.earnings')}</Th>
            <Th align="right">{t('balances.closing')}</Th>
            <Th align="right">{t('balances.return')}</Th>
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {groups.map((group) => {
            const owner = group.householdMemberId ? ownerNames?.get(group.householdMemberId) : undefined;
            return (
              <Fragment key={group.key}>
                <tr className="bg-gray-50 dark:bg-gray-700/50">
                  <Td>
                    <div className="font-semibold">{group.name}</div>
                    {owner && (
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {t('funds.owner', { name: owner })}
                      </div>
                    )}
                  </Td>
                  <Td align="right">{money(group.opening, group.currencyCode)}</Td>
                  <Td align="right">{money(group.earnings, group.currencyCode)}</Td>
                  <Td align="right">{money(group.closing, group.currencyCode)}</Td>
                  <Td align="right">{null}</Td>
                </tr>
                {group.fundIds.map((id) => {
                  const fund = byId.get(id);
                  if (!fund) return null;
                  const b = fund.balances;
                  return (
                    <tr key={id}>
                      <Td>
                        <div className="pl-3">{fund.accountName}</div>
                        <div className="pl-3 text-xs text-gray-500 dark:text-gray-400">
                          {fund.trackingMethod === 'units'
                            ? t('balances.unitsTracked')
                            : b?.lastStatementDate
                              ? t('balances.statementTo', { date: formatDate(b.lastStatementDate) })
                              : t('balances.noStatement')}
                        </div>
                        {b?.valuation?.missingPrice && (
                          <div className="pl-3 text-xs text-amber-700 dark:text-amber-300">
                            {t('balances.missingPrice')}
                          </div>
                        )}
                        {b?.valuation && b.valuation.missingRatePairs.length > 0 && (
                          <div className="pl-3 text-xs text-amber-700 dark:text-amber-300">
                            {t('balances.missingRate', { pairs: b.valuation.missingRatePairs.join(', ') })}
                          </div>
                        )}
                        {b?.valuation?.approximate && (
                          <div className="pl-3 text-xs text-gray-500 dark:text-gray-400">
                            {t('balances.olderPrice')}
                          </div>
                        )}
                      </Td>
                      <Td align="right">{money(b?.opening ?? null, fund.currencyCode)}</Td>
                      <Td align="right">{money(b?.earnings ?? null, fund.currencyCode)}</Td>
                      <Td align="right">{money(b?.closing ?? null, fund.currencyCode)}</Td>
                      <Td align="right">
                        {b?.returnPercent == null ? '—' : formatSignedPercent(b.returnPercent)}
                      </Td>
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-gray-200 dark:border-gray-700 p-4 text-sm text-gray-600 dark:text-gray-400">
        {t('balances.note')}
      </p>
    </section>
  );
}
