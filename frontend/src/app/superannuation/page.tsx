'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageLayout } from '@/components/layout/PageLayout';
import { SuperannuationBalancesTable } from '@/components/superannuation/SuperannuationBalancesTable';
import { SuperannuationCarryForward } from '@/components/superannuation/SuperannuationCarryForward';
import { SuperannuationCapsCard } from '@/components/superannuation/SuperannuationCapsCard';
import { SuperannuationFundAccounts } from '@/components/superannuation/SuperannuationFundAccounts';
import { SuperannuationFundsTable } from '@/components/superannuation/SuperannuationFundsTable';
import { SuperannuationSettingsForm } from '@/components/superannuation/SuperannuationSettingsForm';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useOnUndoRedo } from '@/hooks/useOnUndoRedo';
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers';
import { accountsApi } from '@/lib/accounts';
import { categoriesApi } from '@/lib/categories';
import { getErrorMessage } from '@/lib/errors';
import { sumMoney } from '@/lib/format';
import { formatNameList } from '@/lib/helpers/format-name-list';
import { exchangeRatesApi, type CurrencyInfo } from '@/lib/exchange-rates';
import { createLogger } from '@/lib/logger';
import { superannuationApi, superannuationYearOf } from '@/lib/superannuation';
import type { Account } from '@/types/account';
import type { Category } from '@/types/category';
import type {
  SuperannuationFund,
  SuperCarryForward,
  SuperannuationSettings,
  SuperannuationSummary,
} from '@/types/superannuation';

const logger = createLogger('Superannuation');

/** The owner's balances before the year, only when every one is known. */
function recordedBalance(summary: SuperannuationSummary, owner: string | null): number | null {
  const groups = summary.groups.filter((g) => g.householdMemberId === owner);
  const known = groups.every((g) => g.opening !== null && g.currencyCode === summary.currencyCode);
  return groups.length > 0 && known
    ? sumMoney(
        groups.map((g) => g.opening as number),
        2,
      )
    : null;
}

export default function SuperannuationPage() {
  return (
    <ProtectedRoute>
      <SuperannuationContent />
    </ProtectedRoute>
  );
}

/**
 * Australian superannuation (docs/specs/superannuation.md): the year's
 * contributions against the caps, each fund's contributions and deductions,
 * which investment accounts are funds, and the reader's caps and categories.
 */
function SuperannuationContent() {
  const t = useTranslations('taxes.superannuation');
  const locale = useLocale();
  const today = useFinancialToday();
  const [year, setYear] = useState(() => superannuationYearOf(today));
  const [summary, setSummary] = useState<SuperannuationSummary | null>(null);
  const [settings, setSettings] = useState<SuperannuationSettings | null>(null);
  const [funds, setFunds] = useState<SuperannuationFund[]>([]);
  const [carry, setCarry] = useState<SuperCarryForward | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const { members, reload: reloadMembers } = useHouseholdMembers();
  const reload = useCallback(() => {
    setReloadKey((k) => k + 1);
    reloadMembers();
  }, [reloadMembers]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const [
          summaryData,
          settingsData,
          fundRows,
          accountRows,
          categoryRows,
          currencyRows,
          carryData,
        ] = await Promise.all([
            superannuationApi.getSummary(year),
            superannuationApi.getSettings(),
            superannuationApi.listFunds(),
            accountsApi.getAll(),
            categoriesApi.getAll(),
            exchangeRatesApi.getCurrencies().catch(() => [] as CurrencyInfo[]),
            superannuationApi.getCarryForward(year),
          ]);
        if (cancelled) return;
        setSummary(summaryData);
        setSettings(settingsData);
        setFunds(fundRows);
        setAccounts(accountRows);
        setCategories(categoryRows);
        setCurrencies(currencyRows);
        setCarry(carryData);
      } catch (error) {
        if (cancelled) return;
        toast.error(getErrorMessage(error, t('toasts.loadFailed')));
        logger.error(error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [year, reloadKey, t]);

  useOnUndoRedo(reload);

  const yearLabel = t('year.label', {
    start: String(year - 1),
    end: String(year).slice(-2),
  });

  return (
    <PageLayout>
      <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8 space-y-6">
        <PageHeader title={t('title')} subtitle={t('subtitle')} help='superannuation' />

        {isLoading || !summary || !settings ? (
          <LoadingSpinner text={t('loading')} />
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => setYear((y) => y - 1)} aria-label={t('year.previous')}>
                <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
              </Button>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{yearLabel}</h2>
              <Button variant="outline" onClick={() => setYear((y) => y + 1)} aria-label={t('year.next')}>
                <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            {summary.unconfiguredRoles.length > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
                {t('unconfigured', {
                  roles: formatNameList(
                    locale,
                    summary.unconfiguredRoles.map((r) => t(`roles.${r}`)),
                  ),
                })}
              </p>
            )}

            <SuperannuationCapsCard summary={summary} />

            {carry?.applies &&
              carry.financialYear === summary.financialYear &&
              carry.people.map((person) => (
                <SuperannuationCarryForward
                  key={`${carry.financialYear}:${JSON.stringify(person)}`}
                  financialYear={carry.financialYear}
                  currencyCode={carry.currencyCode}
                  person={person}
                  ownerName={
                    carry.people.length === 1
                      ? null
                      : (members.find((m) => m.id === person.householdMemberId)?.name ??
                        t('carry.unassigned'))
                  }
                  recordedBalance={recordedBalance(summary, person.householdMemberId)}
                  onSaved={reload}
                />
              ))}

            {summary.funds.length > 0 && (
              <SuperannuationFundsTable
                funds={summary.funds}
                ownerNames={new Map(members.map((m) => [m.id, m.name]))}
              />
            )}

            {summary.funds.some((f) => f.balances) && (
              <SuperannuationBalancesTable
                funds={summary.funds}
                groups={summary.groups}
                ownerNames={new Map(members.map((m) => [m.id, m.name]))}
              />
            )}

            <SuperannuationFundAccounts accounts={accounts} funds={funds} members={members} onChanged={reload} />

            <SuperannuationSettingsForm
              key={`${settings.saved}:${settings.currencyCode}:${settings.concessionalCap}`}
              settings={settings}
              categories={categories}
              currencies={currencies}
              onSaved={reload}
            />
          </>
        )}
      </main>
    </PageLayout>
  );
}
