import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { CashFlowForecastPlot, paddedBalanceDomain } from './CashFlowForecastPlot';
import type { CashFlowForecast } from './useCashFlowForecast';

// The recharts mock, with the Y axis and the lines recorded so the domain the
// plot asks for and the lines it draws can be read back.
vi.mock('recharts', async () => {
  const base = (await import('@/test/recharts-mock')).rechartsMock();
  return {
    ...base,
    YAxis: ({ domain }: { domain?: unknown }) => <div data-testid="y-axis" data-domain={JSON.stringify(domain)} />,
    Line: ({ dataKey }: { dataKey?: string }) => <div data-testid="account-line" data-key={dataKey} />,
  };
});

const POINTS = [
  { date: '2026-12-20', balance: 1000, balances: { a1: 600, a2: 400 }, transactions: [] },
  { date: '2026-12-21', balance: 1400, balances: { a1: 800, a2: 600 }, transactions: [] },
  { date: '2026-12-22', balance: 1200, balances: { a1: 700, a2: 500 }, transactions: [] },
];

const forecast = (over: Partial<CashFlowForecast> = {}): CashFlowForecast => ({
  accountOptions: [],
  orderedAccountIds: ['a1', 'a2'],
  isMultiAccount: true,
  noMatchingAccounts: false,
  chartCurrency: 'CAD',
  points: POINTS,
  accountLines: [
    { accountId: 'a1', name: 'Everyday', color: '#111' },
    { accountId: 'a2', name: 'Bills', color: '#222' },
  ],
  missingCurrencies: [],
  unknownEstimates: [],
  unknownLoanCredits: [],
  crossCurrencyCredits: [],
  summary: { startingBalance: 1000, endingBalance: 1200, minBalance: 1000, maxBalance: 1400, goesNegative: false },
  totalForecastedTransactions: 2,
  ...over,
});

const draw = (props: Partial<Parameters<typeof CashFlowForecastPlot>[0]> = {}) =>
  render(
    <CashFlowForecastPlot forecast={forecast()} accounts={[]} scheduledTransactions={[]} {...props} />,
  );

describe('paddedBalanceDomain', () => {
  it('pushes the lowest and highest balance out by a share of the range', () => {
    expect(paddedBalanceDomain([1000, 1400, 1200], 0.1)).toEqual([960, 1440]);
  });

  it('pads below zero the same way', () => {
    expect(paddedBalanceDomain([-500, 500], 0.1)).toEqual([-600, 600]);
  });

  it('gives a flat forecast a margin of its own, not a zero-height axis', () => {
    expect(paddedBalanceDomain([1000, 1000], 0.1)).toEqual([900, 1100]);
    expect(paddedBalanceDomain([0, 0], 0.1)).toEqual([-1, 1]);
  });

  it('has no domain for no points', () => {
    expect(paddedBalanceDomain([], 0.1)).toBeNull();
  });
});

describe('CashFlowForecastPlot', () => {
  it('draws a line for each account beside the total, with its legend, by default', () => {
    draw();
    expect(screen.getAllByTestId('account-line')).toHaveLength(2);
    expect(screen.getByRole('list', { name: 'Forecast lines' })).toBeInTheDocument();
    expect(screen.getByTestId('y-axis')).toHaveAttribute('data-domain', JSON.stringify(['auto', 'auto']));
  });

  it('draws the total alone, with no account lines or legend, when asked', () => {
    draw({ totalOnly: true });
    expect(screen.queryAllByTestId('account-line')).toHaveLength(0);
    expect(screen.queryByRole('list', { name: 'Forecast lines' })).not.toBeInTheDocument();
  });

  it('fits the Y axis to the forecast range plus and minus the share asked for', () => {
    draw({ totalOnly: true, yAxisPadding: 0.1 });
    // Range 1000 to 1400: 400, so 40 either side.
    expect(screen.getByTestId('y-axis')).toHaveAttribute('data-domain', JSON.stringify([960, 1440]));
  });
});
