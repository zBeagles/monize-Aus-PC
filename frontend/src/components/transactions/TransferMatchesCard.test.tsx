import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import { TransferMatchesCard } from './TransferMatchesCard';

const api = vi.hoisted(() => ({ getTransferMatches: vi.fn(), linkTransferMatch: vi.fn() }));
vi.mock('@/lib/transactions', () => ({ transactionsApi: api }));

const side = (id: string, name: string, amount: number) => ({
  id,
  accountId: `acc-${id}`,
  accountName: name,
  transactionDate: '2026-12-01',
  amount,
  currencyCode: 'AUD',
  payeeName: null,
});
const match = { from: side('a', 'Everyday', -50), to: side('b', 'Savings', 50) };

async function mount(onLinked = vi.fn(), onView = vi.fn()) {
  await act(async () => {
    render(<TransferMatchesCard reloadKey={1} onLinked={onLinked} onView={onView} />);
  });
  return onLinked;
}

describe('TransferMatchesCard', () => {
  beforeEach(() => {
    api.getTransferMatches.mockReset().mockResolvedValue([match]);
    api.linkTransferMatch.mockReset().mockResolvedValue(undefined);
  });

  it('renders nothing when there is nothing to suggest', async () => {
    api.getTransferMatches.mockResolvedValue([]);
    await mount();
    expect(screen.queryByTestId('transfer-matches')).toBeNull();
  });

  it('opens either side for review without linking', async () => {
    const onView = vi.fn();
    await mount(vi.fn(), onView);
    fireEvent.click(screen.getByRole('button', { name: 'View Everyday' }));
    fireEvent.click(screen.getByRole('button', { name: 'View Savings' }));
    expect(onView.mock.calls).toEqual([['a'], ['b']]);
    expect(api.linkTransferMatch).not.toHaveBeenCalled();
  });

  it('links the pair the user confirms', async () => {
    const onLinked = await mount();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Link as transfer' }));
    });
    expect(api.linkTransferMatch).toHaveBeenCalledWith(match);
    expect(onLinked).toHaveBeenCalled();
    expect(screen.queryByTestId('transfer-matches')).toBeNull();
  });

  it('hides a dismissed pair without writing', async () => {
    await mount();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Not a transfer' }));
    });
    expect(api.linkTransferMatch).not.toHaveBeenCalled();
    expect(screen.queryByTestId('transfer-matches')).toBeNull();
  });
});
