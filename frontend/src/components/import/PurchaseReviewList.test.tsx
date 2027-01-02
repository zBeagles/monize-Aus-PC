import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@/test/render';
import { PurchaseReviewList } from './PurchaseReviewList';
import { SplitPurchaseDialog } from './SplitPurchaseDialog';

const api = vi.hoisted(() => ({ list: vi.fn(), getStatusCounts: vi.fn(), get: vi.fn(), split: vi.fn() }));
vi.mock('@/lib/email-receipts-api', () => ({ emailReceiptsApi: { receipts: api } }));
vi.mock('@/hooks/useReceiptParserLookups', () => ({
  useReceiptParserLookups: () => ({ state: { status: 'loading' }, reload: vi.fn() }),
}));
vi.mock('@/lib/logger', () => ({
  createLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));

describe('PurchaseReviewList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getStatusCounts.mockResolvedValue({});
  });

  it('asks only for export purchases and says when none are left', async () => {
    api.list.mockResolvedValue([]);
    await act(async () => {
      render(<PurchaseReviewList refreshKey={0} />);
    });
    expect(api.list).toHaveBeenCalledWith(undefined, undefined, undefined, 0, { origin: 'export' });
    expect(api.getStatusCounts).toHaveBeenCalledWith({ origin: 'export' });
    expect(screen.getByText('Nothing to review')).toBeInTheDocument();
  });

  it('sends what is typed in the search box', async () => {
    vi.useFakeTimers();
    api.list.mockResolvedValue([]);
    await act(async () => {
      render(<PurchaseReviewList refreshKey={0} />);
    });
    await act(async () => {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'apple' } });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    vi.useRealTimers();
    expect(api.list).toHaveBeenLastCalledWith(undefined, undefined, undefined, 0, { search: 'apple', origin: 'export' });
  });

  it('shows a failed request as an error, not as an empty list', async () => {
    api.list.mockRejectedValue(new Error('boom'));
    await act(async () => {
      render(<PurchaseReviewList refreshKey={0} />);
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to review')).not.toBeInTheDocument();
  });
});

describe('SplitPurchaseDialog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('splits the ticked lines and greys out lines held elsewhere', async () => {
    api.get.mockResolvedValue({
      parsed: {
        currency: 'AUD',
        items: [
          { name: 'Cable', qty: 1, amount: 100000, categoryId: null },
          { name: 'Lamp', qty: 1, amount: 200000, categoryId: null },
          { name: 'Mug', qty: 1, amount: 50000, categoryId: null },
        ],
      },
      otherPartLines: [
        { name: 'Desk', amount: 900000, transaction: { date: '2026-01-07', amount: -90, currencyCode: 'AUD' } },
      ],
    });
    api.split.mockResolvedValue({});
    const onSplit = vi.fn();
    await act(async () => {
      render(<SplitPurchaseDialog receiptId="r1" onClose={vi.fn()} onSplit={onSplit} />);
    });

    expect(screen.getByRole('checkbox', { name: 'Desk' })).toBeDisabled();
    expect(screen.getByText(/On the transaction of/)).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Split' });
    expect(confirm).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: /Cable/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Mug/ }));
    await act(async () => {
      fireEvent.click(confirm);
    });

    expect(api.split).toHaveBeenCalledWith('r1', [0, 2]);
    expect(onSplit).toHaveBeenCalled();
  });
});
