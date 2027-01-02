import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@/test/render';
import { PurchaseReviewList } from './PurchaseReviewList';

const api = vi.hoisted(() => ({ list: vi.fn(), getStatusCounts: vi.fn() }));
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

  it('shows a failed request as an error, not as an empty list', async () => {
    api.list.mockRejectedValue(new Error('boom'));
    await act(async () => {
      render(<PurchaseReviewList refreshKey={0} />);
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to review')).not.toBeInTheDocument();
  });
});
