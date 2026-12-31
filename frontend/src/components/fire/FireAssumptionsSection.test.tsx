import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { FireAssumptionsSection } from './FireAssumptionsSection';
import { fireInputsFixture } from './fire-fixtures';
import type { Account } from '@/types/account';
import type { FireHomeLoan } from '@/types/fire';

const account = (id: string, name: string, accountType: string) =>
  ({ id, name, accountType, isClosed: false }) as Account;
const accounts = [account('loan', 'Home loan', 'MORTGAGE'), account('savings', 'Savings', 'SAVINGS')];

function show(picked: string[], linkedHomeLoans: FireHomeLoan[] | null) {
  const onChange = vi.fn();
  render(
    <FireAssumptionsSection
      inputs={{ ...fireInputsFixture(), mortgage: null, homeLoanAccountIds: picked }}
      onChange={onChange}
      accounts={accounts}
      linkedHomeLoans={linkedHomeLoans}
    />,
  );
  return onChange;
}

describe('FireAssumptionsSection home loans', () => {
  it('offers only loans and mortgages, and keeps the typed loan', () => {
    const onChange = show([], []);
    fireEvent.click(screen.getByRole('button', { name: /Nothing picked/ }));
    expect(screen.queryByRole('checkbox', { name: 'Savings' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Home loan' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ homeLoanAccountIds: ['loan'] }));
    expect(screen.getByRole('button', { name: 'Add a home loan' })).toBeInTheDocument();
  });

  it('says why a loan may be missing from the list', () => {
    show([], []);
    expect(screen.getByText(/needs its payment schedule set up/)).toBeInTheDocument();
  });

  it('shows what was read from a picked loan', () => {
    show(
      ['loan'],
      [{ id: 'loan', name: 'Home loan', balance: 400000, interestRate: 0.06, offsetBalance: 1000, repayment: 3000, periodsPerYear: 12 }],
    );
    expect(screen.getByText(/Home loan: owes .*400,000.* repaying .*36,000/)).toBeInTheDocument();
  });

  it('says it is still reading while the figures are stale', () => {
    show(['loan'], null);
    expect(screen.getByText('Reading the loans...')).toBeInTheDocument();
  });
});
