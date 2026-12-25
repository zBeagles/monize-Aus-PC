import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import CapitalGainsPage from './page';
import type { CapitalGains, CapitalGainsSummary } from '@/types/capital-gains';

const { get, setCpi, setOpeningLoss, setSaleMethod, exportToCsv, members } = vi.hoisted(() => ({
  get: vi.fn(),
  setCpi: vi.fn(),
  setOpeningLoss: vi.fn(),
  setSaleMethod: vi.fn(),
  exportToCsv: vi.fn(),
  members: { current: [] as Array<{ id: string; name: string }> },
}));

vi.mock('@/lib/capital-gains', () => ({ capitalGainsApi: { get, setCpi, setOpeningLoss, setSaleMethod } }));
vi.mock('@/lib/csv-export', () => ({ exportToCsv }));
vi.mock('@/hooks/useHouseholdMembers', () => ({
  useHouseholdMembers: () => ({ members: members.current, loaded: true, error: null, reload: vi.fn() }),
}));
vi.mock('@/hooks/useFinancialToday', () => ({ useFinancialToday: () => '2026-03-31' }));
vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Spec example 1: 750.00 net.
const summary = (part: Partial<CapitalGainsSummary> = {}): CapitalGainsSummary => ({
  otherGains: 250, discountGains: 1000, losses: 0, lossesBroughtForward: 0, lossesApplied: 0,
  discount: 500, netCapitalGain: 750, knownNetCapitalGain: 750, lossesCarriedForward: 0,
  statementOtherGains: 0, statementDiscountGains: 0, netGainBeyondStatements: 750, newRulesGain: 0,
  ...part,
});

const answer = (part: Partial<CapitalGains> = {}): CapitalGains => ({
  financialYear: 2026, startDate: '2025-07-01', endDate: '2026-06-30', householdMemberId: null,
  openingLoss: null, unassignedOpeningLoss: null,
  disposals: [{
    transactionId: 't1', date: '2026-02-01', kind: 'sale', accountId: 'a1', accountName: 'Brokerage',
    securityId: 's1', symbol: 'VAS', securityName: 'Vanguard', method: 'fifo', share: 1,
    quantity: 150, proceeds: 3000, cost: 1750, gain: 1250,
    parcels: [
      { acquiredOn: '2024-01-10', quantity: 100, proceeds: 2000, cost: 1000, gain: 1000, discountable: true, gap: null },
      { acquiredOn: '2025-12-01', quantity: 50, proceeds: 1000, cost: 750, gain: 250, discountable: false, gap: null },
    ],
  }],
  gaps: [], unknownPriorYears: [], missingCurrencies: [], cpi: [], missingQuarters: [], summary: summary(), unavailable: null,
  ...part,
});

describe('CapitalGainsPage', () => {
  beforeEach(() => {
    members.current = [];
    exportToCsv.mockReset();
    get.mockReset().mockResolvedValue(answer());
    setOpeningLoss.mockReset().mockResolvedValue(undefined);
    setSaleMethod.mockReset().mockResolvedValue(undefined);
    setCpi.mockReset().mockResolvedValue(undefined);
  });

  it('shows the net gain, the figure for the Tax Estimate and each parcel', async () => {
    render(<CapitalGainsPage />);
    expect(await screen.findByText('Net capital gain')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('750.00');
    expect(screen.getByText(/enter .*750\.00 as your net capital gain/)).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('None')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(2026, null);
  });

  it('labels a partial figure, names what is missing and gives no estimate figure', async () => {
    get.mockResolvedValue(answer({
      gaps: [
        { securityId: 's1', symbol: 'VAS', securityName: null, accountName: 'Brokerage', reason: 'unitsNotRecorded', pairs: [] },
        { securityId: 's2', symbol: 'VTI', securityName: null, accountName: 'US', reason: 'unknownRate', pairs: ['USD/AUD'] },
      ],
      unknownPriorYears: [2024],
      missingCurrencies: ['NZD'],
      summary: summary({ netCapitalGain: null, knownNetCapitalGain: 120, netGainBeyondStatements: null }),
    }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText(/from what is known \(incomplete\)/)).toBeInTheDocument();
    expect(screen.getByText(/VAS in Brokerage: more units were sold/)).toBeInTheDocument();
    expect(screen.getByText(/VTI in US: no exchange rate for USD\/AUD/)).toBeInTheDocument();
    expect(screen.getByText(/earlier years are incomplete \(FY2024\)/)).toBeInTheDocument();
    expect(screen.getByText(/\(NZD\)/)).toBeInTheDocument();
    expect(screen.queryByText(/In the Tax Estimate/)).not.toBeInTheDocument();
  });

  it('says to enter 0 when losses reduce the statement gains', async () => {
    get.mockResolvedValue(answer({
      summary: summary({ statementOtherGains: 20, statementDiscountGains: 280, netCapitalGain: 120, netGainBeyondStatements: -40 }),
    }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText(/take .*40\.00 off .*enter 0 there/)).toBeInTheDocument();
    expect(screen.getByText(/Includes gains from your investment tax statements/)).toBeInTheDocument();
  });

  it('changes which units a sale used, then reloads', async () => {
    render(<CapitalGainsPage />);
    fireEvent.change(await screen.findByLabelText(/Units sold for VAS/), { target: { value: 'lowestGain' } });
    await waitFor(() => expect(setSaleMethod).toHaveBeenCalledWith('t1', 'lowestGain'));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('saves the losses carried in, for the person shown', async () => {
    members.current = [{ id: 'm1', name: 'Alex' }];
    get.mockResolvedValue(answer({ householdMemberId: 'm1' }));
    render(<CapitalGainsPage />);
    const input = await screen.findByLabelText('Unused losses carried into FY2026');
    fireEvent.change(input, { target: { value: '400' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'Save losses' }));
    await waitFor(() => expect(setOpeningLoss).toHaveBeenCalledWith('m1', 2026, 400));
  });

  it('clears losses entered for the year shown', async () => {
    get.mockResolvedValue(answer({ openingLoss: { financialYear: 2026, amount: 400 } }));
    render(<CapitalGainsPage />);
    const input = await screen.findByLabelText('Unused losses carried into FY2026');
    expect(input).toHaveValue('400.00');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'Save losses' }));
    await waitFor(() => expect(setOpeningLoss).toHaveBeenCalledWith(null, 2026, null));
  });

  it('says when the losses were entered for another year', async () => {
    get.mockResolvedValue(answer({ openingLoss: { financialYear: 2025, amount: 400 } }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText(/entered the losses carried into FY2025/)).toBeInTheDocument();
  });

  it('asks whose the losses are when they were entered before there were people', async () => {
    get.mockResolvedValue(answer({ unassignedOpeningLoss: { financialYear: 2025, amount: 400 } }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText(/400\.00 .*FY2025 before you added people/)).toBeInTheDocument();
  });

  it('names units moved to another person', async () => {
    const [sale] = answer().disposals;
    get.mockResolvedValue(answer({
      disposals: [{ ...sale, kind: 'ownerChange', method: null, proceeds: null, gain: null }],
      gaps: [{ securityId: 's1', symbol: 'VAS', securityName: null, accountName: 'Brokerage', reason: 'changedOwner', pairs: [] }],
      summary: summary({ netCapitalGain: null, netGainBeyondStatements: null }),
    }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText('Moved to another owner')).toBeInTheDocument();
    expect(screen.getByText(/counts as a sale at market value/)).toBeInTheDocument();
  });

  it('exports one row per parcel', async () => {
    render(<CapitalGainsPage />);
    await screen.findByText('Net capital gain');
    fireEvent.click(screen.getByRole('button', { name: /export/i }));
    const csv = screen.queryByRole('menuitem', { name: /csv/i }) ?? screen.queryByRole('button', { name: /^csv/i });
    if (csv) fireEvent.click(csv);
    expect(exportToCsv).toHaveBeenCalledTimes(1);
    expect(exportToCsv.mock.calls[0][2]).toHaveLength(2);
  });

  it('shows an unknown amount as unknown, never as zero', async () => {
    const [sale] = answer().disposals;
    get.mockResolvedValue(answer({
      disposals: [{
        ...sale, kind: 'costBase', method: null, share: 0.5, cost: null, gain: null,
        parcels: [{ acquiredOn: null, quantity: 1, proceeds: 10, cost: null, gain: null, discountable: false, gap: 'unknownCost' }],
      }],
    }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText('Not recorded')).toBeInTheDocument();
    expect(screen.getByText('Brokerage (your share)')).toBeInTheDocument();
    expect(screen.getByText('Payment above the cost base')).toBeInTheDocument();
    expect(screen.queryByText('None')).not.toBeInTheDocument();
  });

  it('gives the reason when there is no figure, and offers a retry on failure', async () => {
    get.mockResolvedValue(answer({ summary: null, disposals: [], unavailable: 'currencyNotAud' }));
    const { unmount } = render(<CapitalGainsPage />);
    expect(await screen.findByText(/Set your default currency to AUD/)).toBeInTheDocument();
    unmount();
    get.mockRejectedValue(new Error('offline'));
    render(<CapitalGainsPage />);
    expect(await screen.findByRole('button', { name: /retry|try again/i })).toBeInTheDocument();
  });

  it('says when nothing was sold in the year', async () => {
    get.mockResolvedValue(answer({ disposals: [] }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText('No sales in FY2026')).toBeInTheDocument();
  });

  it('shows the two parts of a sale from 1 July 2027 and saves a missing CPI number', async () => {
    const base = answer();
    get.mockResolvedValue(answer({
      disposals: [{
        ...base.disposals[0],
        parcels: [
          { ...base.disposals[0].parcels[0], period: 'beforeReform' },
          { ...base.disposals[0].parcels[1], period: 'afterReform', gain: null, gap: 'unknownCpi' },
        ],
      }],
      missingQuarters: ['2027-Q3'],
      summary: summary({ newRulesGain: 350 }),
    }));
    render(<CapitalGainsPage />);
    expect(await screen.findByText('Up to 30 June 2027')).toBeInTheDocument();
    expect(screen.getByText('From 1 July 2027')).toBeInTheDocument();
    expect(screen.getByText(/350\.00 of your gains accrued from 1 July 2027/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('September 2027 quarter'), { target: { value: '101.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save September 2027 quarter' }));
    await waitFor(() => expect(setCpi).toHaveBeenCalledWith('2027-Q3', 101.5));
  });
});
