'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ReportError } from '@/components/reports/ReportError';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { gainLossColor, moneyDecimalsForCurrency, roundMoney, withCurrencyCode } from '@/lib/format';
import { investmentTaxStatementsApi } from '@/lib/investment-tax-statements';
import type { SecurityDetail } from '@/types/investment';
import type { SecurityCostBase } from '@/types/investment-tax-statement';

/**
 * What the AMIT figures on this security's tax statements did to its cost base,
 * and what a sale today would gain against it
 * (docs/specs/amit-cost-base-adjustment.md section 8). Money is in the
 * security's currency; the cost base, value and gain are the accounts table's
 * own figures, so the two cannot disagree.
 */
export function SecurityAmitCostBaseCard({ detail }: { detail: SecurityDetail }) {
  const t = useTranslations('securityDetail');
  const { formatCurrency, defaultCurrency } = useNumberFormat();
  const securityId = detail.security.id;
  const currency = detail.security.currencyCode;
  const [data, setData] = useState<SecurityCostBase | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const result = await investmentTaxStatementsApi.securityCostBase(securityId);
        if (cancelled) return;
        setData(result);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [securityId]);

  // `detail` is a new object after every reload (a trade, an undo, a price
  // refresh), so the card re-reads with the page.
  useEffect(() => load(), [load, detail]);

  const money = (amount: number | null) =>
    amount === null ? (
      <span className="text-gray-500 dark:text-gray-400">{t('cards.valueUnknown')}</span>
    ) : (
      withCurrencyCode(formatCurrency(amount, currency), currency, defaultCurrency)
    );

  if (failed) {
    return (
      <div className={`${CARD_CLASS} p-4`}>
        <ReportError inline message={t('amit.loadFailed')} onRetry={load} />
      </div>
    );
  }
  if (!data) return null;

  const effects = new Map(data.accounts.map((a) => [a.accountId, a.amitEffect]));
  const rows = detail.accounts.filter((a) => effects.has(a.accountId));
  const places = moneyDecimalsForCurrency(currency);

  return (
    <div className={`${CARD_CLASS} p-4`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('amit.title')}</h3>
        <Link
          href="/taxes/investment-tax-statements"
          className="text-sm text-blue-600 hover:underline dark:text-blue-400"
        >
          {t('amit.manage')}
        </Link>
      </div>

      {data.statements.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('amit.none')}</p>
      ) : (
        <>
          {rows.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className={TABLE_CLASS}>
                  <thead>
                    <tr>
                      <Th>{t('amit.columns.account')}</Th>
                      <Th align="right">{t('amit.columns.before')}</Th>
                      <Th align="right">{t('amit.columns.change')}</Th>
                      <Th align="right">{t('amit.columns.now')}</Th>
                      <Th align="right">{t('amit.columns.value')}</Th>
                      <Th align="right">{t('amit.columns.gain')}</Th>
                    </tr>
                  </thead>
                  <tbody className={TABLE_BODY_CLASS}>
                    {rows.map((account) => {
                      const effect = effects.get(account.accountId) ?? 0;
                      return (
                        <tr key={account.accountId}>
                          <Td>{account.accountName}</Td>
                          <Td align="right">
                            {money(account.costBasis === null ? null : roundMoney(account.costBasis - effect, places))}
                          </Td>
                          <Td align="right">{money(effect)}</Td>
                          <Td align="right">{money(account.costBasis)}</Td>
                          <Td align="right">{money(account.marketValue)}</Td>
                          <Td align="right">
                            <span className={account.gainLoss === null ? '' : gainLossColor(account.gainLoss)}>
                              {money(account.gainLoss)}
                            </span>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('amit.ifSoldHint')}</p>
            </>
          ) : (
            data.accounts.length === 0 && (
              <p className="text-sm text-gray-600 dark:text-gray-400">{t('amit.noAdjustment')}</p>
            )
          )}

          <h4 className="mt-4 mb-2 text-sm font-semibold text-gray-900 dark:text-gray-100">{t('amit.yearsTitle')}</h4>
          <div className="overflow-x-auto">
            <table className={TABLE_CLASS}>
              <thead>
                <tr>
                  <Th>{t('amit.columns.year')}</Th>
                  <Th>{t('amit.columns.account')}</Th>
                  <Th align="right">{t('amit.columns.increase')}</Th>
                  <Th align="right">{t('amit.columns.decrease')}</Th>
                  <Th align="right">{t('amit.columns.net')}</Th>
                </tr>
              </thead>
              <tbody className={TABLE_BODY_CLASS}>
                {data.statements.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      {t('amit.year', { year: String(s.financialYear) })}
                      {s.returnOfCapitalInYear && s.amitCostBaseDecrease > 0 && (
                        <span className="block text-xs text-amber-700 dark:text-amber-400">
                          {t('amit.returnOfCapitalWarning')}
                        </span>
                      )}
                    </Td>
                    <Td>{s.accountName}</Td>
                    <Td align="right">{money(s.amitCostBaseIncrease)}</Td>
                    <Td align="right">{money(s.amitCostBaseDecrease)}</Td>
                    <Td align="right">{money(roundMoney(s.amitCostBaseIncrease - s.amitCostBaseDecrease, places))}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
