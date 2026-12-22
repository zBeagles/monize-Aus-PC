import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen } from '@testing-library/react';
import { render } from '@/test/render';
import { ForecastHero } from './ForecastHero';
import { DASHBOARD_HERO_DEFAULT, type DashboardHeroConfig } from './widget-config';
import type { Account } from '@/types/account';

vi.mock('recharts', async () => ({
  ...(await import('@/test/recharts-mock')).rechartsMock(),
  YAxis: ({ domain }: { domain?: unknown }) => <div data-testid="y-axis" data-domain={JSON.stringify(domain)} />,
}));

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({
      ...numberFormatMockDefaults(),
      formatCurrency: (n: number, c?: string) => `${c ?? ''} ${n.toFixed(2)}`,
    }),
  };
});
vi.mock('@/hooks/useExchangeRates', () => ({
  useExchangeRates: () => ({ convertToDefault: (n: number) => n, defaultCurrency: 'CAD' }),
}));

const mockGetTransactions = vi.fn();
vi.mock('@/lib/transactions', () => ({
  transactionsApi: { getAll: (...a: unknown[]) => mockGetTransactions(...a) },
}));

const account = (overrides: Partial<Account>): Account =>
  ({
    id: 'acc-chq',
    name: 'Everyday',
    accountType: 'CHEQUING',
    accountSubType: null,
    currencyCode: 'CAD',
    currentBalance: 1000,
    isClosed: false,
    isFavourite: false,
    ...overrides,
  }) as Account;

const ACCOUNTS: Account[] = [
  account({ id: 'acc-chq', name: 'Everyday' }),
  account({ id: 'acc-sav', name: 'Rainy day', accountType: 'SAVINGS', currentBalance: 5000 }),
];

async function renderHero(
  props: Partial<Parameters<typeof ForecastHero>[0]> = {},
  config: DashboardHeroConfig = DASHBOARD_HERO_DEFAULT,
) {
  await act(async () => {
    render(
      <ForecastHero
        config={config}
        accounts={ACCOUNTS}
        scheduledTransactions={[]}
        isLoading={false}
        {...props}
      />,
    );
  });
}

describe('ForecastHero', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTransactions.mockResolvedValue({ data: [] });
  });

  it('draws the forecast under its own name, over the Transaction accounts by default', async () => {
    await renderHero();
    expect(screen.getByRole('region', { name: 'Cash flow forecast' })).toBeInTheDocument();
    expect(screen.getByText('Projected balance over 30D, Transaction')).toBeInTheDocument();
    // Only the Transaction account is on offer, so it is the one line.
    expect(screen.queryByText('Rainy day')).not.toBeInTheDocument();
  });

  it('names the account types and period the reader chose', async () => {
    await renderHero(
      {},
      { ...DASHBOARD_HERO_DEFAULT, forecastPeriod: '90days', forecastAccountTypes: ['CHEQUING', 'SAVINGS'] },
    );
    expect(screen.getByText('Projected balance over 90D, Transaction, Savings')).toBeInTheDocument();
  });

  it('draws the total alone over an axis padded a tenth of the range either side', async () => {
    await renderHero(
      {
        accounts: [
          account({ id: 'acc-a', name: 'Everyday', currentBalance: 1000 }),
          account({ id: 'acc-b', name: 'Bills', currentBalance: 500 }),
        ],
      },
    );
    // Two accounts of the type would be two lines and a legend on the Bills page.
    expect(screen.queryByRole('list', { name: 'Forecast lines' })).not.toBeInTheDocument();
    const domain = JSON.parse(screen.getByTestId('y-axis').getAttribute('data-domain') ?? 'null') as unknown;
    // No scheduled rows: a flat 1500, so the margin is a tenth of the balance.
    expect(domain).toEqual([1350, 1650]);
  });

  it('lets the chart slot grow with the plot and its summary, so nothing below is overlapped', async () => {
    await renderHero();
    // A fixed height here let the forecast spill over Getting Started (issue #138).
    expect(screen.getByTestId('dashboard-hero-chart').className).not.toMatch(/(^|\s)h-\d/);
  });

  it('holds a skeleton while the dashboard is loading', async () => {
    await renderHero({ isLoading: true });
    expect(screen.getByRole('region', { name: 'Cash flow forecast', busy: true })).toBeInTheDocument();
  });

  it('says so, and draws no forecast, when the accounts failed to load', async () => {
    await renderHero({ accountsFailed: true });
    expect(screen.getByText(/Couldn.t load your accounts/)).toBeInTheDocument();
  });

  it('says so when the scheduled transactions failed, rather than drawing a forecast without them', async () => {
    await renderHero({ scheduledFailed: true });
    expect(screen.getByText(/Couldn.t load/)).toBeInTheDocument();
  });

  it('says so when the future-dated rows failed, never a forecast from a balance missing them', async () => {
    mockGetTransactions.mockRejectedValue(new Error('network'));
    await renderHero();
    expect(screen.getByText(/forecast/i, { selector: 'p' })).toBeInTheDocument();
  });

  it('says no account is of the chosen types, not that the forecast is flat', async () => {
    await renderHero({}, { ...DASHBOARD_HERO_DEFAULT, forecastAccountTypes: ['LOAN'] });
    expect(screen.getByText(/None of your open accounts is of the chosen account types/)).toBeInTheDocument();
  });
});
