'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { accountsApi } from '@/lib/accounts';
import { categoriesApi } from '@/lib/categories';
import { DailyBalancePoint } from '@/lib/balance-history';
import { buildEquitySeries, sumLoanSeries } from '@/lib/asset-equity';
import { createLogger } from '@/lib/logger';
import { Button } from '@/components/ui/Button';
import { BalanceHistoryChart } from '@/components/transactions/BalanceHistoryChart';
import { AssetSummaryCards } from './AssetSummaryCards';
import { EquityPanel } from './EquityPanel';
import { UpdateValueDialog } from './UpdateValueDialog';
import type { Account, AccountType } from '@/types/account';
import { ReportError } from '@/components/reports/ReportError';
import { CARD_CLASS } from '@/components/ui/Card';

const logger = createLogger('AssetDetailView');

const LOAN_ACCOUNT_TYPES: AccountType[] = ['LOAN', 'MORTGAGE'];

interface AssetDetailViewProps {
  account: Account;
  /** Reload the account itself (after a value update or loan link change). */
  onAccountChanged?: () => void;
}

/**
 * The asset/other detail body: value figures, value history, and an equity
 * panel when loans are secured on it. Offers an "update value" action that
 * records a balance-adjustment transaction, and loan link/unlink.
 */
export function AssetDetailView({ account, onAccountChanged }: AssetDetailViewProps) {
  const t = useTranslations('accountDetail-asset');
  const currency = account.currencyCode;

  const [loanOptions, setLoanOptions] = useState<Account[]>([]);
  const [securedLoans, setSecuredLoans] = useState<Account[]>([]);
  const [categoryName, setCategoryName] = useState<string | null>(null);
  const [assetBalances, setAssetBalances] = useState<DailyBalancePoint[]>([]);
  const [loanBalances, setLoanBalances] = useState<DailyBalancePoint[][]>([]);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // A failed read is not an asset with no history or no loan. The chart and the
  // equity panel fail independently.
  const [failed, setFailed] = useState({ chart: false, equity: false });
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);
  const isLoading = loadedForId !== account.id;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fail = { accounts: false, asset: false, loan: false };
      const [accounts, categories, assetDaily] = await Promise.all([
        accountsApi.getAll().catch(() => {
          fail.accounts = true;
          return [] as Account[];
        }),
        categoriesApi.getAll().catch(() => []),
        accountsApi.getDailyBalances({ accountIds: account.id }).catch((error) => {
          logger.error('Failed to load value history:', error);
          fail.asset = true;
          return [] as { date: string; balance: number }[];
        }),
      ]);

      const loans = accounts.filter(
        (a) =>
          a.securedAssetAccountId === account.id &&
          !a.isClosed &&
          LOAN_ACCOUNT_TYPES.includes(a.accountType),
      );
      const loanDaily = await Promise.all(
        loans.map((loan) =>
          accountsApi.getDailyBalances({ accountIds: loan.id }).catch(() => {
            fail.loan = true;
            return [] as { date: string; balance: number }[];
          }),
        ),
      );

      if (cancelled) return;
      setFailed({
        chart: fail.asset,
        // The equity panel needs the accounts (to link a loan, to find the
        // secured ones) and every balance history (when loans are secured).
        equity: fail.accounts || fail.loan || (fail.asset && loans.length > 0),
      });
      setLoanOptions(
        accounts.filter(
          (a) =>
            !a.isClosed &&
            !a.isJoint &&
            !a.securedAssetAccountId &&
            LOAN_ACCOUNT_TYPES.includes(a.accountType),
        ),
      );
      setSecuredLoans(loans);
      setCategoryName(
        account.assetCategoryId
          ? (categories.find((c) => c.id === account.assetCategoryId)?.name ?? null)
          : null,
      );
      setAssetBalances(assetDaily.map((r) => ({ date: r.date, balance: r.balance })));
      setLoanBalances(
        loanDaily.map((rows) => rows.map((r) => ({ date: r.date, balance: r.balance }))),
      );
      setLoadedForId(account.id);
    })();
    return () => {
      cancelled = true;
    };
  }, [account, reloadKey]);

  const equitySeries = useMemo(
    () => buildEquitySeries(assetBalances, sumLoanSeries(loanBalances)),
    [assetBalances, loanBalances],
  );

  const retry = () => setReloadKey((k) => k + 1);

  const handleChanged = () => {
    setReloadKey((k) => k + 1);
    onAccountChanged?.();
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button onClick={() => setIsUpdateOpen(true)}>{t('updateValue.open')}</Button>
      </div>

      <AssetSummaryCards account={account} categoryName={categoryName} />

      <section>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
          {t('chart.title')}
        </h2>
        <div className={`${CARD_CLASS} px-2 py-4 sm:p-6`}>
          {!isLoading && failed.chart ? (
            <ReportError inline onRetry={retry} />
          ) : !isLoading && assetBalances.length === 0 ? (
            <p className="text-gray-500 dark:text-gray-400 text-center py-8">{t('chart.empty')}</p>
          ) : (
            <BalanceHistoryChart
              data={assetBalances}
              isLoading={isLoading}
              currencyCode={currency}
              accountName={account.name}
              hideTitle
            />
          )}
        </div>
      </section>

      {!isLoading && failed.equity ? (
        <ReportError onRetry={retry} />
      ) : (
        <EquityPanel
          account={account}
          loans={securedLoans}
          loanOptions={loanOptions}
          assetValue={Number(account.currentBalance) || 0}
          equitySeries={equitySeries}
          currency={currency}
          isLoading={isLoading}
          onChanged={handleChanged}
        />
      )}

      <UpdateValueDialog
        isOpen={isUpdateOpen}
        onClose={() => setIsUpdateOpen(false)}
        account={account}
        onComplete={handleChanged}
      />
    </div>
  );
}
