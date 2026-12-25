import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import type { Account } from '@/types/account';
import type { SuperannuationFund } from '@/types/superannuation';
import type { Transaction } from '@/types/transaction';
import { SuperTransactionGate } from './SuperTransactionGate';

const listFunds = vi.fn();
const saveTransaction = vi.fn();
vi.mock('@/lib/superannuation', () => ({
  superannuationApi: {
    listFunds: () => listFunds(),
    getSettings: () =>
      Promise.resolve({ employerCategoryId: 'cat-sg', feesCategoryId: 'cat-fee', taxCategoryId: null }),
    saveTransaction: (...args: unknown[]) => saveTransaction(...args),
  },
}));
vi.mock('@/lib/categories', () => ({ categoriesApi: { getAll: () => Promise.resolve([]) } }));

const accounts = [
  { id: 'acc-cash', accountType: 'INVESTMENT' },
  { id: 'acc-bank', accountType: 'CHEQUING' },
] as Account[];
const fund = {
  accountId: 'acc-b',
  linkedAccountId: 'acc-cash',
  accountName: 'Example Super',
  currencyCode: 'AUD',
  trackingMethod: 'balance',
  earningsCategoryId: 'cat-earn',
} as SuperannuationFund;
const row = (overrides: Partial<Transaction>): Transaction =>
  ({
    id: 'tx-1',
    accountId: 'acc-cash',
    transactionDate: '2026-06-30',
    amount: -45.5,
    categoryId: 'cat-fee',
    description: 'June fee',
    originalAmount: null,
    isSplit: false,
    isTransfer: false,
    status: 'UNRECONCILED',
    ...overrides,
  }) as Transaction;

const show = (props: Partial<React.ComponentProps<typeof SuperTransactionGate>> = {}) =>
  render(
    <SuperTransactionGate accounts={accounts} accountId="acc-cash" defaultDate="2026-06-30" {...props}>
      <p>ordinary form</p>
    </SuperTransactionGate>,
  );
const typeSelect = () => screen.findByLabelText<HTMLSelectElement>('Type');
const amountBox = () => screen.getByLabelText<HTMLInputElement>('Amount');
const enterAmount = (value: string) => {
  fireEvent.focus(amountBox());
  fireEvent.change(amountBox(), { target: { value } });
  fireEvent.blur(amountBox());
};

describe('SuperTransactionGate', () => {
  beforeEach(() => {
    localStorage.clear();
    listFunds.mockReset().mockResolvedValue([fund]);
    saveTransaction.mockReset().mockResolvedValue({ transactionId: 'tx-new' });
  });

  it('records a deduction by its type, with no sign for the reader to work out', async () => {
    const onSuccess = vi.fn();
    show({ onSuccess });
    fireEvent.change(await typeSelect(), { target: { value: 'insurance' } });
    enterAmount('12.34');
    fireEvent.click(screen.getByRole('button', { name: 'Create Super Transaction' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(saveTransaction).toHaveBeenCalledWith(
      'acc-b',
      { type: 'insurance', date: '2026-06-30', amount: 12.34, description: null },
      undefined,
    );
  });

  it('refuses a missing amount', async () => {
    show();
    await typeSelect();
    fireEvent.click(screen.getByRole('button', { name: 'Create Super Transaction' }));
    expect(await screen.findByText('Enter an amount other than zero')).toBeInTheDocument();
    expect(saveTransaction).not.toHaveBeenCalled();
  });

  it('asks which way an other entry went, and its category', async () => {
    const onSuccess = vi.fn();
    show({ onSuccess });
    fireEvent.change(await typeSelect(), { target: { value: 'other' } });
    fireEvent.change(await screen.findByLabelText('Direction'), { target: { value: 'out' } });
    expect(screen.getByText('Category')).toBeInTheDocument();
    enterAmount('5');
    fireEvent.click(screen.getByRole('button', { name: 'Create Super Transaction' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(saveTransaction.mock.calls[0][1]).toMatchObject({
      type: 'other',
      direction: 'out',
      amount: 5,
      categoryId: null,
    });
  });

  it.each([
    [{}, 'fees', '45.50'],
    [{ categoryId: 'cat-sg', amount: 900 }, 'employer', '900.00'],
    [{ categoryId: 'cat-earn', amount: -80 }, 'earnings', '-80.00'],
    [{ categoryId: 'cat-x', amount: -7 }, 'other', '7.00'],
  ])('reads a row back into its type: %j', async (overrides, type, amount) => {
    show({ transaction: row(overrides) });
    expect((await typeSelect()).value).toBe(type);
    expect(amountBox().value).toBe(amount);
  });

  it('changes the row it was opened on', async () => {
    const onSuccess = vi.fn();
    show({ transaction: row({}), onSuccess });
    await typeSelect();
    enterAmount('50');
    fireEvent.click(screen.getByRole('button', { name: 'Update Super Transaction' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(saveTransaction).toHaveBeenCalledWith(
      'acc-b',
      { type: 'fees', date: '2026-06-30', amount: 50, description: 'June fee' },
      'tx-1',
    );
  });

  it('keeps the window open for the next line of a statement', async () => {
    localStorage.setItem('monize-transaction-submit-mode', JSON.stringify('new'));
    const onCreateAndNew = vi.fn();
    const onSuccess = vi.fn();
    show({ onCreateAndNew, onSuccess });
    fireEvent.change(await typeSelect(), { target: { value: 'tax' } });
    enterAmount('15');
    fireEvent.click(screen.getByRole('button', { name: 'Create Super Transaction & New' }));
    await waitFor(() => expect(onCreateAndNew).toHaveBeenCalled());
    expect(onSuccess).not.toHaveBeenCalled();
    expect((await typeSelect()).value).toBe('tax');
    await waitFor(() => expect(amountBox().value).toBe(''));
  });

  it('offers no earnings where the fund is tracked by units', async () => {
    listFunds.mockResolvedValue([{ ...fund, trackingMethod: 'units', earningsCategoryId: null }]);
    show();
    const options = [...(await typeSelect()).options].map((o) => o.value);
    expect(options).toContain('employer');
    expect(options).not.toContain('earnings');
  });

  it('hands over to the ordinary form when asked', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Use the full form' }));
    expect(screen.getByText('ordinary form')).toBeInTheDocument();
  });

  it('shows the ordinary form at once for an account that cannot be a fund', () => {
    show({ accountId: 'acc-bank' });
    expect(screen.getByText('ordinary form')).toBeInTheDocument();
    expect(listFunds).not.toHaveBeenCalled();
  });

  it.each([
    [{ isTransfer: true }],
    [{ isSplit: true }],
    [{ linkedInvestmentTransactionId: 'it-1' }],
    [{ status: 'RECONCILED' as Transaction['status'] }],
  ])('leaves a row with parts it does not show to the ordinary form: %j', (overrides) => {
    show({ transaction: row(overrides) });
    expect(screen.getByText('ordinary form')).toBeInTheDocument();
  });

  it('falls back to the ordinary form when no fund matches or the lookup fails', async () => {
    listFunds.mockResolvedValue([]);
    const { unmount } = show();
    expect(await screen.findByText('ordinary form')).toBeInTheDocument();
    unmount();
    listFunds.mockRejectedValue(new Error('refused'));
    show();
    expect(await screen.findByText('ordinary form')).toBeInTheDocument();
  });
});
