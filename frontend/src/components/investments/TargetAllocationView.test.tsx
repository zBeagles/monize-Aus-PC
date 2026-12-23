import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';
import { render, screen } from '@/test/render';
import { TargetAllocationView } from './TargetAllocationView';
import { investmentsApi } from '@/lib/investments';
import type { TargetAllocation } from '@/types/investment';

vi.mock('@/lib/investments', () => ({
  investmentsApi: {
    getTargetAllocation: vi.fn(),
    setTargetAllocation: vi.fn(),
    setBalanceMix: vi.fn(),
    getInvestmentAccounts: vi.fn(),
  },
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const row = (assetClass: string, extra: object) => ({
  assetClass,
  assetClassKey: assetClass,
  isOther: false,
  currentValue: 500,
  currentPercent: 50,
  targetPercent: 50,
  targetValue: 500,
  tradeValue: 0,
  ...extra,
});

const result: TargetAllocation = {
  currencyCode: 'AUD',
  targets: [
    { assetClass: 'equity', targetPercent: 60 },
    { assetClass: 'cash', targetPercent: 40 },
  ],
  balances: [
    {
      accountId: 'a1',
      accountName: 'UniSuper',
      currencyCode: 'AUD',
      cashBalance: 500,
      slices: [],
    },
  ],
  rows: [
    row('equity', { targetPercent: 60, targetValue: 600, tradeValue: 100 }),
    row('cash', { targetPercent: 40, targetValue: 400, tradeValue: -100 }),
  ],
  totalValue: 1000,
  knownSubtotal: 1000,
  valuationComplete: true,
  unpricedSymbols: [],
  missingRatePairs: [],
  unclassifiedSymbols: [],
};

describe('TargetAllocationView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(investmentsApi.getTargetAllocation).mockResolvedValue(result);
    vi.mocked(investmentsApi.getInvestmentAccounts).mockResolvedValue([]);
    vi.mocked(investmentsApi.setTargetAllocation).mockResolvedValue(undefined);
    vi.mocked(investmentsApi.setBalanceMix).mockResolvedValue(undefined);
  });

  it('says what to buy and sell and saves the mix', async () => {
    render(<TargetAllocationView />);
    expect(await screen.findByText(/^Buy /)).toHaveTextContent('100');
    expect(screen.getByText(/^Sell /)).toHaveTextContent('100');

    fireEvent.click(screen.getByRole('button', { name: 'Save targets' }));
    await waitFor(() =>
      expect(investmentsApi.setTargetAllocation).toHaveBeenCalledWith(result.targets),
    );
  });

  it('names what is missing and shows no amounts', async () => {
    vi.mocked(investmentsApi.getTargetAllocation).mockResolvedValue({
      ...result,
      valuationComplete: false,
      totalValue: null,
      unpricedSymbols: ['VAS'],
      missingRatePairs: ['USD->AUD'],
      unclassifiedSymbols: ['GIC1'],
      rows: [row('equity', { targetValue: null, tradeValue: null })],
    });
    render(<TargetAllocationView />);
    expect(await screen.findByText(/no price for VAS/)).toBeInTheDocument();
    expect(screen.getByText(/no exchange rate for USD->AUD/)).toBeInTheDocument();
    expect(screen.getByText(/GIC1 has no asset class/)).toBeInTheDocument();
    expect(screen.queryByText(/^Buy (?!and)/)).not.toBeInTheDocument();
  });

  it('offers a retry when loading fails', async () => {
    vi.mocked(investmentsApi.getTargetAllocation).mockRejectedValueOnce(new Error('x'));
    render(<TargetAllocationView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^Buy /)).toBeInTheDocument();
  });

  it('saves what a balance is invested in', async () => {
    render(<TargetAllocationView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Set what it is invested in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(investmentsApi.setBalanceMix).toHaveBeenCalledWith('a1', []));
  });
});
