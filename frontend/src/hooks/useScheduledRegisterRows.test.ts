import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@/test/render';
import { useScheduledRegisterRows } from './useScheduledRegisterRows';
import { transactionsApi } from '@/lib/transactions';

vi.mock('@/lib/transactions', () => ({ transactionsApi: { getAll: vi.fn() } }));

const getAll = vi.mocked(transactionsApi.getAll);

const occurrence = {
  scheduledTransactionId: 'st-1',
  name: 'Rent',
  originalDate: '2026-03-15',
  occurrenceDate: '2026-03-15',
  appliedOn: '2026-03-15',
  overdue: false,
  amount: -100,
  categoryId: null,
  description: null,
  isSplit: false,
};
const forecast = {
  points: [],
  withheld: false,
  gaps: [],
  unavailable: false,
  overdue: null,
  occurrences: [occurrence],
};
const base = {
  forecast,
  account: { id: 'a1', userId: 'u1', currencyCode: 'AUD' } as never,
  filters: { accountIds: ['a1'] },
  startDate: '',
  endDate: '',
  sort: { field: 'date', direction: 'desc' } as never,
  pagination: { page: 1, limit: 50, total: 1, totalPages: 1 } as never,
  transactions: [],
  schedules: [],
  categories: [],
};

describe('useScheduledRegisterRows', () => {
  beforeEach(() => getAll.mockReset());

  it('lists nothing while no forecast is drawn', () => {
    const { result } = renderHook(() => useScheduledRegisterRows({ ...base, forecast: null }));
    expect(result.current.scheduledRows).toEqual([]);
  });

  it('lists the forecast occurrences on the account ledger', () => {
    const { result } = renderHook(() => useScheduledRegisterRows(base));
    expect(result.current.scheduledRows.map((row) => row.transaction.amount)).toEqual([-100]);
    expect(getAll).not.toHaveBeenCalled();
  });

  it('lists nothing once the register is narrowed', () => {
    const { result } = renderHook(() =>
      useScheduledRegisterRows({ ...base, filters: { accountIds: ['a1'], search: 'x' } as never }),
    );
    expect(result.current.scheduledRows).toEqual([]);
  });

  it('reads where the next page begins when there is one', async () => {
    getAll.mockResolvedValue({ data: [{ transactionDate: '2026-04-01' }] } as never);
    renderHook(() =>
      useScheduledRegisterRows({
        ...base,
        pagination: { page: 1, limit: 50, total: 80, totalPages: 2 } as never,
      }),
    );
    await waitFor(() => expect(getAll).toHaveBeenCalledWith(expect.objectContaining({ page: 51, limit: 1 })));
  });
});
