import { describe, it, expect, vi, beforeEach } from 'vitest';
import { oldestUnreconciledRegisterRow } from './register-unreconciled-landing';
import { TransactionStatus } from '@/types/transaction';

const mockGetAll = vi.fn();
vi.mock('@/lib/transactions', () => ({
  transactionsApi: { getAll: (...args: unknown[]) => mockGetAll(...args) },
}));

describe('oldestUnreconciledRegisterRow', () => {
  beforeEach(() => {
    mockGetAll.mockReset();
    mockGetAll.mockResolvedValue({ data: [{ id: 'tx-old' }] });
  });

  it('asks for the oldest unreconciled or cleared row under the filters', async () => {
    await expect(
      oldestUnreconciledRegisterRow({ accountIds: ['a'], startDate: '2026-01-01' }),
    ).resolves.toBe('tx-old');
    expect(mockGetAll).toHaveBeenCalledWith({
      accountIds: ['a'],
      startDate: '2026-01-01',
      statuses: [TransactionStatus.UNRECONCILED, TransactionStatus.CLEARED],
      sortBy: 'date',
      sortDirection: 'asc',
      page: 1,
      limit: 1,
    });
  });

  it('narrows a status filter already in force', async () => {
    await oldestUnreconciledRegisterRow({
      statuses: [TransactionStatus.CLEARED, TransactionStatus.RECONCILED],
    });
    expect(mockGetAll.mock.calls[0][0].statuses).toEqual([TransactionStatus.CLEARED]);
  });

  it('asks nothing when the filter shows no outstanding status', async () => {
    await expect(
      oldestUnreconciledRegisterRow({ statuses: [TransactionStatus.RECONCILED] }),
    ).resolves.toBeNull();
    expect(mockGetAll).not.toHaveBeenCalled();
  });

  it('answers null when there is no such row', async () => {
    mockGetAll.mockResolvedValue({ data: [] });
    await expect(oldestUnreconciledRegisterRow({})).resolves.toBeNull();
  });
});
