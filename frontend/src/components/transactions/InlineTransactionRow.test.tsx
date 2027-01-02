import { scheduledTransactionsApi } from '@/lib/scheduled-transactions';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@/test/render';
import { TransactionList } from './TransactionList';
import { transactionsApi } from '@/lib/transactions';
import { Transaction, TransactionStatus } from '@/types/transaction';

vi.mock('@/lib/scheduled-transactions', () => ({
  scheduledTransactionsApi: { findMatch: vi.fn(), match: vi.fn(), unmatch: vi.fn(), suggestMatches: vi.fn() },
}));

vi.mock('@/lib/transactions', () => ({
  transactionsApi: { update: vi.fn(), duplicateCandidates: vi.fn(), mergeDuplicates: vi.fn() },
}));

const base = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  userId: 'user-1',
  accountId: 'acc-1',
  account: { id: 'acc-1', name: 'Chequing', accountType: 'CHEQUING' },
  transactionDate: '2024-01-15',
  payeeId: null,
  payeeName: 'Grocery Store',
  payee: null,
  categoryId: null,
  category: null,
  amount: -50,
  currencyCode: 'AUD',
  exchangeRate: 1,
  originalAmount: null,
  originalCurrencyCode: null,
  description: 'Weekly groceries',
  referenceNumber: null,
  status: TransactionStatus.UNRECONCILED,
  isSplit: false,
  isTransfer: false,
} as unknown as Transaction;

describe('editing a register row in place', () => {
  const onEdit = vi.fn();
  const onRefresh = vi.fn();
  const onNextUnreconciled = vi.fn();
  const stepRef: { current: (() => void) | null } = { current: null };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(transactionsApi.update).mockResolvedValue(base);
    vi.mocked(scheduledTransactionsApi.findMatch).mockResolvedValue({ match: null, options: [], held: null });
    vi.mocked(scheduledTransactionsApi.match).mockResolvedValue({ held: true });
    vi.mocked(scheduledTransactionsApi.suggestMatches).mockResolvedValue({});
  });

  const renderList = async (overrides: Partial<Transaction> = {}) => {
    await act(async () => {
      render(
        <TransactionList
          transactions={[{ ...base, ...overrides }]}
          onEdit={onEdit}
          onRefresh={onRefresh}
          onNextUnreconciled={onNextUnreconciled}
          stepUnreconciledRef={stepRef}
          inlineEdit={{ payees: [], categories: [] }}
        />,
      );
    });
  };
  const clickRow = async () => {
    await act(async () => {
      fireEvent.click(screen.getByText('Grocery Store'));
    });
  };
  const description = () => screen.getByRole('textbox', { name: 'Description' });

  it('turns a clicked row into fields and saves only what changed on Enter', async () => {
    await renderList();
    await clickRow();
    expect(onEdit).not.toHaveBeenCalled();

    fireEvent.change(description(), { target: { value: 'Milk' } });
    await act(async () => {
      fireEvent.keyDown(description(), { key: 'Enter' });
    });

    expect(transactionsApi.update).toHaveBeenCalledWith(base.id, { description: 'Milk' });
    expect(onRefresh).toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Description' })).not.toBeInTheDocument();
  });

  it.each(['Category', 'Payee'])('saves on Enter from the open %s box', async (name) => {
    await renderList();
    await clickRow();
    fireEvent.change(description(), { target: { value: 'Milk' } });
    const box = screen.getByRole('textbox', { name });
    await act(async () => {
      fireEvent.focus(box);
    });
    await act(async () => {
      fireEvent.keyDown(box, { key: 'Enter' });
    });
    expect(transactionsApi.update).toHaveBeenCalledWith(base.id, { description: 'Milk' });
  });

  it('names a matching bill and records the match', async () => {
    const match = {
      scheduledTransactionId: 'bill-1',
      name: 'Power',
      originalDate: '2026-01-15',
      dueDate: '2026-01-15',
      amount: -50,
      currencyCode: 'USD',
    };
    vi.mocked(scheduledTransactionsApi.findMatch).mockResolvedValue({ match, options: [match], held: null });
    await renderList();
    await clickRow();
    expect(screen.getByText(/Matches Power, due/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Match' }));
    });
    expect(scheduledTransactionsApi.match).toHaveBeenCalledWith(base.id, match);
    expect(onRefresh).toHaveBeenCalled();
  });

  it('will not match over unsaved edits', async () => {
    vi.mocked(scheduledTransactionsApi.findMatch).mockResolvedValue({ options: [], held: null, match: {
      scheduledTransactionId: 'bill-1',
      name: 'Power',
      originalDate: '2026-01-15',
      dueDate: '2026-01-15',
      amount: -50,
      currencyCode: 'USD',
    } });
    await renderList();
    await clickRow();
    fireEvent.change(description(), { target: { value: 'Milk' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Match' }));
    });
    expect(scheduledTransactionsApi.match).not.toHaveBeenCalled();
  });

  it('merges into a bill chosen by hand', async () => {
    const bill = {
      scheduledTransactionId: 'bill-2',
      name: 'Water',
      originalDate: '2026-03-01',
      dueDate: '2026-03-01',
      amount: -80,
      currencyCode: 'USD',
    };
    vi.mocked(scheduledTransactionsApi.findMatch).mockResolvedValue({ match: null, options: [bill], held: null });
    await renderList();
    await clickRow();
    expect(screen.queryByRole('button', { name: 'Match' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Other bill' }));
    const box = screen.getByRole('textbox', { name: 'Bill or deposit' });
    await act(async () => {
      fireEvent.focus(box);
    });
    await act(async () => {
      fireEvent.click(screen.getByText(/^Water, due/));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Merge into bill' }));
    });
    expect(scheduledTransactionsApi.match).toHaveBeenCalledWith(base.id, bill);
    expect(onRefresh).toHaveBeenCalled();
  });

  it('matches from the row button without opening the editor', async () => {
    const match = {
      scheduledTransactionId: 'bill-1',
      name: 'Power',
      originalDate: '2026-01-15',
      dueDate: '2026-01-15',
      amount: -50,
      currencyCode: 'USD',
    };
    vi.mocked(scheduledTransactionsApi.suggestMatches).mockResolvedValue({
      [base.id]: { match, held: false },
    });
    await renderList({ id: base.id });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Match' }));
    });
    expect(scheduledTransactionsApi.match).toHaveBeenCalledWith(base.id, match);
    expect(screen.queryByRole('textbox', { name: 'Description' })).not.toBeInTheDocument();
  });

  it('merges the ticked duplicate lines into the row', async () => {
    vi.mocked(transactionsApi.duplicateCandidates).mockResolvedValue([
      {
        id: 'copy-1',
        date: '2026-01-16',
        amount: -50,
        currencyCode: 'USD',
        payeeName: 'Copy payee',
        categoryName: null,
        description: null,
      },
    ]);
    vi.mocked(transactionsApi.mergeDuplicates).mockResolvedValue({ merged: 1 });
    await renderList();
    await clickRow();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    });
    expect(screen.getByRole('checkbox', { name: /Copy payee/ })).toHaveFocus();
    fireEvent.click(screen.getByRole('checkbox', { name: /Copy payee/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Merge 1 line' }));
    });
    expect(transactionsApi.mergeDuplicates).toHaveBeenCalledWith(base.id, ['copy-1']);
    expect(onRefresh).toHaveBeenCalled();
  });

  it('shows a held match and releases it', async () => {
    vi.mocked(scheduledTransactionsApi.findMatch).mockResolvedValue({
      match: null,
      options: [],
      held: { name: 'Power', dueDate: '2026-01-15' },
    });
    await renderList();
    await clickRow();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Unmatch' }));
    });
    expect(scheduledTransactionsApi.unmatch).toHaveBeenCalledWith(base.id);
  });

  it('drops the edit on Escape without writing', async () => {
    await renderList();
    await clickRow();
    fireEvent.change(description(), { target: { value: 'Milk' } });
    fireEvent.keyDown(description(), { key: 'Escape' });

    expect(transactionsApi.update).not.toHaveBeenCalled();
    expect(screen.getByText('Weekly groceries')).toBeInTheDocument();
  });

  it('writes nothing when nothing changed', async () => {
    await renderList();
    await clickRow();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(transactionsApi.update).not.toHaveBeenCalled();
  });

  it('asks before changing the amount of a reconciled transaction', async () => {
    await renderList({ status: TransactionStatus.RECONCILED });
    await clickRow();
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    fireEvent.focus(amount);
    fireEvent.change(amount, { target: { value: '-60' } });
    await act(async () => {
      fireEvent.keyDown(amount, { key: 'Enter' });
    });
    expect(transactionsApi.update).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    });
    expect(transactionsApi.update).toHaveBeenCalledWith(base.id, { amount: -60 });
  });

  it('frees the other rows once a dirty row leaves the page', async () => {
    const other = { ...base, id: 'other', payeeName: 'Bakery', isSplit: true } as Transaction;
    const list = (transactions: Transaction[]) => (
      <TransactionList
        transactions={transactions}
        onEdit={onEdit}
        inlineEdit={{ payees: [], categories: [] }}
      />
    );
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(list([base]));
    });
    await clickRow();
    fireEvent.change(description(), { target: { value: 'Milk' } });
    await act(async () => view.rerender(list([other])));
    await act(async () => {
      fireEvent.click(screen.getByText('Bakery'));
    });
    expect(onEdit).toHaveBeenCalledWith(other);
  });

  it('opens the full form from More', async () => {
    await renderList();
    await clickRow();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['transfer', { isTransfer: true }],
    ['split', { isSplit: true }],
    ['void', { status: TransactionStatus.VOID }],
  ])('opens the full form for a %s row', async (_name, overrides) => {
    await renderList(overrides);
    await clickRow();
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });

  it('does not step to the next unreconciled row over unsaved edits', async () => {
    await renderList();
    await clickRow();
    const next = screen.getByRole('button', { name: 'Step to the next unreconciled transaction' });

    fireEvent.change(description(), { target: { value: 'Milk' } });
    fireEvent.click(next);
    act(() => stepRef.current?.());
    expect(onNextUnreconciled).not.toHaveBeenCalled();
    expect(description()).toHaveValue('Milk');

    fireEvent.change(description(), { target: { value: 'Weekly groceries' } });
    fireEvent.click(next);
    expect(onNextUnreconciled).toHaveBeenCalledTimes(1);
  });
});
