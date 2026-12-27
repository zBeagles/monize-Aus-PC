import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import type { Account } from '@/types/account';
import { fundCandidates, SuperannuationFundAccounts } from './SuperannuationFundAccounts';

const upsertFund = vi.fn();
const removeFund = vi.fn();
const updateAccount = vi.fn();
const recordBalance = vi.fn();
const getOptions = vi.fn();
vi.mock('@/lib/investments', () => ({ investmentsApi: { getSecurities: () => Promise.resolve([]) } }));
vi.mock('@/lib/accounts', () => ({
  accountsApi: { update: (...args: unknown[]) => updateAccount(...args) },
}));
vi.mock('@/lib/superannuation', () => ({
  superannuationApi: {
    upsertFund: (...args: unknown[]) => upsertFund(...args),
    removeFund: (...args: unknown[]) => removeFund(...args),
    recordBalance: (...args: unknown[]) => recordBalance(...args),
    getOptions: (...args: unknown[]) => getOptions(...args),
  },
}));

const account = (overrides: Partial<Account>): Account =>
  ({
    id: 'acc-b',
    name: 'Industry Super',
    accountType: 'INVESTMENT',
    accountSubType: 'INVESTMENT_BROKERAGE',
    isClosed: false,
    ...overrides,
  }) as Account;

describe('fundCandidates', () => {
  it('offers brokerage and standalone investment accounts, not cash halves or other types', () => {
    const accounts = [
      account({}),
      account({ id: 'acc-c', accountSubType: 'INVESTMENT_CASH' }),
      account({ id: 'acc-s', accountSubType: null }),
      account({ id: 'acc-x', accountType: 'CHEQUING', accountSubType: null }),
      account({ id: 'acc-closed', isClosed: true }),
    ];
    expect(fundCandidates(accounts).map((a) => a.id)).toEqual(['acc-b', 'acc-s']);
  });
});

describe('SuperannuationFundAccounts', () => {
  beforeEach(() => {
    upsertFund.mockReset().mockResolvedValue({});
    removeFund.mockReset().mockResolvedValue(undefined);
    getOptions
      .mockReset()
      .mockResolvedValue({ options: [], splits: [], switches: [], beforeSwitching: 0, inconsistent: null });
  });

  it('marks an account as a fund when switched on', async () => {
    const onChanged = vi.fn();
    render(<SuperannuationFundAccounts accounts={[account({})]} funds={[]} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Industry Super is a super fund' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(upsertFund).toHaveBeenCalledWith('acc-b', null);
  });

  it('counts an account holding a Super Fund security without a switch', () => {
    render(
      <SuperannuationFundAccounts
        accounts={[account({ id: 'acc-s', name: 'Super Fund Holding' })]}
        funds={[{ id: 'acc-s', accountId: 'acc-s', accountName: 'Super Fund Holding', currencyCode: 'AUD', isClosed: false, preservationDate: null, householdMemberId: null,
    detected: true, linkedAccountId: null, earningsCategoryId: null, fundName: null, trackingMethod: 'units' as const }]}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.queryByRole('switch', { name: 'Super Fund Holding is a super fund' })).not.toBeInTheDocument();
    expect(screen.getByText('Super Fund Holding')).toBeInTheDocument();
    expect(screen.getByText('Counts as a super fund because it holds a Super Fund security')).toBeInTheDocument();
  });

  it('unmarks a fund when switched off', async () => {
    const onChanged = vi.fn();
    render(
      <SuperannuationFundAccounts
        accounts={[account({})]}
        funds={[{ id: 'f', accountId: 'acc-b', accountName: 'Industry Super', currencyCode: 'AUD', isClosed: false, preservationDate: null, householdMemberId: null, detected: false, fundName: null, linkedAccountId: null, earningsCategoryId: null, trackingMethod: 'units' as const }]}
        onChanged={onChanged}
      />,
    );
    expect(screen.getByText('Access date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Industry Super is a super fund' }));
    await waitFor(() => expect(removeFund).toHaveBeenCalledWith('acc-b'));
  });

  it('says what to do with no investment account', () => {
    render(<SuperannuationFundAccounts accounts={[]} funds={[]} onChanged={vi.fn()} />);
    expect(screen.getByText('No investment accounts yet')).toBeInTheDocument();
  });

  it('sets a fund owner on its account, and says how to add people when there are none', async () => {
    updateAccount.mockReset().mockResolvedValue({});
    const onChanged = vi.fn();
    const fund = { id: 'f', accountId: 'acc-b', accountName: 'Industry Super', currencyCode: 'AUD', isClosed: false, preservationDate: null, householdMemberId: null, detected: false, fundName: null, linkedAccountId: null, earningsCategoryId: null, trackingMethod: 'units' as const };
    const { rerender } = render(
      <SuperannuationFundAccounts accounts={[account({})]} funds={[fund]} onChanged={onChanged} />,
    );
    expect(screen.getByText(/add each person under Settings, Household/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Owner of Industry Super')).not.toBeInTheDocument();

    rerender(
      <SuperannuationFundAccounts
        accounts={[account({})]}
        funds={[fund]}
        members={[{ id: 'm-1', name: 'Alex', sortOrder: 0, accountCount: 0 }]}
        onChanged={onChanged}
      />,
    );
    fireEvent.change(screen.getByLabelText('Owner of Industry Super'), { target: { value: 'm-1' } });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(updateAccount).toHaveBeenCalledWith('acc-b', { householdMemberId: 'm-1' });
  });

  const investment = {
    id: 'f',
    accountId: 'acc-b',
    accountName: 'Industry Super',
    currencyCode: 'AUD',
    isClosed: false,
    preservationDate: null,
    householdMemberId: null,
    detected: false,
    fundName: null,
    linkedAccountId: null,
    earningsCategoryId: null,
    trackingMethod: 'units' as const,
  };

  it('saves the fund name and tracking method of an investment', async () => {
    const onChanged = vi.fn();
    render(<SuperannuationFundAccounts accounts={[account({})]} funds={[investment]} onChanged={onChanged} />);
    fireEvent.change(screen.getByLabelText('Fund name of Industry Super'), { target: { value: ' UniSuper ' } });
    fireEvent.change(screen.getByLabelText('How Industry Super is tracked'), { target: { value: 'balance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(upsertFund).toHaveBeenCalledWith('acc-b', null, {
      fundName: 'UniSuper',
      trackingMethod: 'balance',
    });
  });

  it('records a statement balance for a balance-tracked investment', async () => {
    recordBalance.mockReset().mockResolvedValue({ earnings: 100, transactionId: 't' });
    const onChanged = vi.fn();
    render(
      <SuperannuationFundAccounts
        accounts={[account({ currencyCode: 'AUD' })]}
        funds={[{ ...investment, trackingMethod: 'balance' }]}
        onChanged={onChanged}
      />,
    );
    const input = await screen.findByLabelText('Statement balance of Industry Super');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1100' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'Record balance' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(recordBalance).toHaveBeenCalledWith('acc-b', expect.any(String), 1100);
  });
});
