import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@/test/render';
import { EquityPanel } from './EquityPanel';
import type { Account } from '@/types/account';

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({ ...numberFormatMockDefaults(), formatCurrency: (a: number) => `$${a.toFixed(2)}` }),
  };
});vi.mock('@/components/transactions/BalanceHistoryChart', () => ({
  BalanceHistoryChart: () => <div data-testid="equity-chart" />,
}));

const mockUpdate = vi.fn();
vi.mock('@/hooks/useExchangeRates', () => ({
  useExchangeRates: () => ({
    convert: (amount: number, from: string) =>
      from === 'CAD' ? amount : from === 'USD' ? amount * 2 : null,
    ratesUnavailable: false,
    ratesFailed: false,
  }),
}));
vi.mock('@/lib/accounts', () => ({
  accountsApi: { update: (...a: unknown[]) => mockUpdate(...a) },
}));

const asset = { id: 'asset-1', name: 'House', currencyCode: 'CAD', currentBalance: 500000 } as Account;
const loan = {
  id: 'loan-1',
  name: 'Mortgage',
  accountType: 'MORTGAGE',
  currencyCode: 'CAD',
  currentBalance: -300000,
} as Account;

beforeEach(() => {
  vi.clearAllMocks();
  mockUpdate.mockResolvedValue({});
});

const second = { ...loan, id: 'loan-2', name: 'Fixed', currentBalance: -100000 } as Account;

const renderPanel = (loans: Account[], loanOptions: Account[] = [], onChanged = vi.fn()) =>
  render(
    <EquityPanel
      account={asset}
      loans={loans}
      loanOptions={loanOptions}
      assetValue={500000}
      equitySeries={[{ date: '2026-01-01', balance: 100000 }]}
      currency="CAD"
      isLoading={false}
      onChanged={onChanged}
    />,
  );

describe('EquityPanel', () => {
  it('adds a chosen loan', async () => {
    const onChanged = vi.fn();
    renderPanel([], [loan], onChanged);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'loan-1' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Link Loan' }));
    });
    expect(mockUpdate).toHaveBeenCalledWith('loan-1', { securedAssetAccountId: 'asset-1' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('totals two loans on one property and unlinks one', async () => {
    renderPanel([loan, second]);
    expect(screen.getByText('$300000.00')).toBeInTheDocument();
    expect(screen.getAllByText('$100000.00')).toHaveLength(2); // second loan and equity
    expect(screen.getByText('$400000.00')).toBeInTheDocument(); // total owed
    expect(screen.getByTestId('equity-chart')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Unlink Fixed' }));
    });
    expect(mockUpdate).toHaveBeenCalledWith('loan-2', { securedAssetAccountId: null });
  });

  it('withholds equity and the chart when a rate is missing', () => {
    renderPanel([loan, { ...second, currencyCode: 'GBP' } as Account]);
    expect(screen.getByText(/no exchange rate from GBP to CAD/)).toBeInTheDocument();
    expect(screen.getByText('(partial total)')).toBeInTheDocument();
    expect(screen.queryByTestId('equity-chart')).not.toBeInTheDocument();
  });

  it('converts a foreign loan for the totals but does not chart it', () => {
    renderPanel([{ ...second, currencyCode: 'USD' } as Account]);
    expect(screen.getByText('$200000.00')).toBeInTheDocument(); // total owed
    expect(screen.getByText('$300000.00')).toBeInTheDocument(); // equity
    expect(screen.queryByTestId('equity-chart')).not.toBeInTheDocument();
  });

  it('keeps a closed loan out of the list and total but charts its history', () => {
    renderPanel([loan, { ...second, isClosed: true } as Account]);
    expect(screen.queryByRole('link', { name: 'Fixed' })).not.toBeInTheDocument();
    expect(screen.getByText('$200000.00')).toBeInTheDocument(); // equity
    expect(screen.getByTestId('equity-chart')).toBeInTheDocument();
  });

  it('offers no picker or unlink on a joint property', () => {
    render(
      <EquityPanel
        account={{ ...asset, isJoint: true } as Account}
        loans={[loan]}
        loanOptions={[second]}
        assetValue={500000}
        equitySeries={[]}
        currency="CAD"
        isLoading={false}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Unlink/ })).not.toBeInTheDocument();
  });

  it('shows a hint when there are no loans to link', () => {
    renderPanel([]);
    expect(
      screen.getByText('No loan or mortgage accounts are available to link.'),
    ).toBeInTheDocument();
  });
});
