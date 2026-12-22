'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { Account, AccountType } from '@/types/account';
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import { FORECAST_PERIOD_LABELS, type FutureTransaction } from '@/lib/forecast';
import { loadFutureTransactions } from '@/lib/future-transactions';
import { useReportData } from '@/hooks/useReportData';
import { CashFlowForecastPlot } from '@/components/bills/CashFlowForecastPlot';
import { useCashFlowForecast } from '@/components/bills/useCashFlowForecast';
import type { DashboardHeroConfig } from './widget-config';
import { HeroCaption, HeroLayout, HeroMessage, HeroSkeleton } from './hero-parts';

/** Stand-in while the rows load; stable so it does not rebuild the forecast. */
const NO_FUTURE_TRANSACTIONS: FutureTransaction[] = [];
/** The plot's own empty list of accounts: every account of the chosen types. */
const NO_ACCOUNT_IDS: string[] = [];
/** The share of the forecast's range the hero's Y axis extends beyond it, each side. */
const HERO_Y_AXIS_PADDING = 0.1;

interface ForecastHeroProps {
  config: DashboardHeroConfig;
  accounts: Account[];
  scheduledTransactions: ScheduledTransaction[];
  isLoading: boolean;
  /** The accounts request failed: no balances to project from. */
  accountsFailed?: boolean;
  /** The scheduled transactions request failed; the projection would look complete without them. */
  scheduledFailed?: boolean;
}

/**
 * The forecast set: the Bills & Deposits page's cash flow forecast over the
 * accounts of the chosen types (Transaction accounts unless the reader picked
 * others in Hero Settings). The projection is built by the same hook from the
 * same inputs, and drawn by the same plot, as the page and the widget, so the
 * three cannot disagree about it.
 */
export function ForecastHero({
  config,
  accounts,
  scheduledTransactions,
  isLoading,
  accountsFailed = false,
  scheduledFailed = false,
}: ForecastHeroProps) {
  const t = useTranslations('dashboard');
  const tb = useTranslations('bills');
  const tc = useTranslations('common');
  const label = t('hero.forecastLabel');
  const accountTypes = config.forecastAccountTypes as AccountType[];

  // The current balance excludes posted rows dated after today, so a forecast
  // without them is wrong rather than partial: they load once the dashboard's
  // own data has, and again whenever it reloads.
  const untitled = tb('forecast.untitledTransaction');
  const {
    data: futureTransactions,
    isLoading: futureLoading,
    error: futureError,
  } = useReportData(
    () => (isLoading ? Promise.resolve(null) : loadFutureTransactions(untitled)),
    [isLoading, untitled],
  );

  const forecast = useCashFlowForecast({
    accounts,
    scheduledTransactions,
    futureTransactions: futureTransactions ?? NO_FUTURE_TRANSACTIONS,
    period: config.forecastPeriod,
    accountIds: NO_ACCOUNT_IDS,
    accountTypes,
  });

  const typeNames = useMemo(
    () => accountTypes.map((type) => tc(`accountTypes.${type}` as Parameters<typeof tc>[0])).join(', '),
    [accountTypes, tc],
  );

  // No rows and no error is a load not yet started, not a failure.
  const loading = isLoading || futureLoading || (futureTransactions === null && !futureError);
  if (loading) return <HeroSkeleton label={label} />;

  const figures = (
    <>
      <HeroCaption>{t('cashFlowForecast.title')}</HeroCaption>
      <div className="text-sm text-gray-600 dark:text-gray-300">
        {t('hero.forecastScope', {
          period: FORECAST_PERIOD_LABELS[config.forecastPeriod],
          types: typeNames || t('cashFlowForecast.allAccountTypes'),
        })}
      </div>
    </>
  );

  let chart;
  if (accountsFailed) chart = <HeroMessage>{t('accountsLoadFailed')}</HeroMessage>;
  else if (scheduledFailed) chart = <HeroMessage>{t('upcomingBills.loadFailed')}</HeroMessage>;
  // Never a forecast without the future-dated rows: it would project from a
  // balance missing them and look complete.
  else if (futureError) chart = <HeroMessage>{t('cashFlowForecast.loadFailed')}</HeroMessage>;
  else if (forecast.noMatchingAccounts) chart = <HeroMessage>{t('cashFlowForecast.noMatchingAccounts')}</HeroMessage>;
  else {
    chart = (
      <CashFlowForecastPlot
        forecast={forecast}
        accounts={accounts}
        scheduledTransactions={scheduledTransactions}
        chartClassName="h-56"
        // The hero shows the total alone, over an axis padded by a tenth of the
        // forecast's range either side of it, so a flat forecast is not a ruler.
        totalOnly
        yAxisPadding={HERO_Y_AXIS_PADDING}
      />
    );
  }

  return <HeroLayout label={label} figures={figures} chart={chart} chartSizesItself />;
}
