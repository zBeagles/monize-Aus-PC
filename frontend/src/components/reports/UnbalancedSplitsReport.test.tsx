import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { UnbalancedSplitsReport } from './UnbalancedSplitsReport';

const mocks = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn(), exportToCsv: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/built-in-reports', () => ({ builtInReportsApi: { getUnbalancedSplits: mocks.get } }));
vi.mock('@/lib/csv-export', () => ({ exportToCsv: mocks.exportToCsv }));
vi.mock('@/components/ui/ExportDropdown', () => ({
  ExportDropdown: ({ onExportCsv }: any) => <button onClick={onExportCsv}>CSV</button>,
}));
vi.mock('@/components/ui/DateRangeSelector', () => ({ DateRangeSelector: () => null }));
const range = { start: '', end: '2026-03-15' };
vi.mock('@/hooks/useReportPeriod', () => ({
  useReportPeriod: () => ({ dateRange: 'all', setDateRange: vi.fn(), resolvedRange: range, isValid: true }),
}));

const row = {
  id: 'tx-1',
  transactionDate: '2020-02-01',
  amount: -100,
  splitTotal: -90,
  difference: -10,
  currencyCode: 'AUD',
  payeeName: 'Hardware Store',
  description: null,
  accountId: 'acc-1',
  accountName: 'Everyday',
};

describe('UnbalancedSplitsReport', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists each split with its difference and opens the transaction, closed accounts included', async () => {
    mocks.get.mockResolvedValue({ transactions: [row], totalCount: 1 });
    render(<UnbalancedSplitsReport />);

    fireEvent.click(await screen.findByText('Hardware Store'));

    expect(screen.getByText('1 split does not add up')).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith({ startDate: undefined, endDate: '2026-03-15', limit: 500 });
    expect(mocks.push).toHaveBeenCalledWith('/transactions?accountStatus=all&targetTransactionId=tx-1');
  });

  it('says how many it left out past the row limit', async () => {
    mocks.get.mockResolvedValue({ transactions: [row], totalCount: 501 });
    render(<UnbalancedSplitsReport />);
    expect(await screen.findByText('Showing the latest 1 of 501')).toBeInTheDocument();
  });

  it('exports amounts as numbers', async () => {
    mocks.get.mockResolvedValue({ transactions: [row], totalCount: 1 });
    render(<UnbalancedSplitsReport />);
    await screen.findByText('Hardware Store');
    fireEvent.click(screen.getByText('CSV'));
    expect(mocks.exportToCsv).toHaveBeenCalledWith('unbalanced-splits', expect.any(Array), [
      ['2020-02-01', 'Hardware Store', '', 'Everyday', 'AUD', -100, -90, -10],
    ]);
  });

  it('says so when every split adds up', async () => {
    mocks.get.mockResolvedValue({ transactions: [], totalCount: 0 });
    render(<UnbalancedSplitsReport />);
    expect(await screen.findByText('Every split adds up')).toBeInTheDocument();
  });

  it('shows a failed request as an error, not as nothing to fix', async () => {
    mocks.get.mockRejectedValue(new Error('down'));
    render(<UnbalancedSplitsReport />);
    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
    expect(screen.queryByText('Every split adds up')).not.toBeInTheDocument();
  });
});
