import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@/test/render';
import { FirePensionAssets } from './FirePensionAssets';
import { fireInputsFixture } from './fire-fixtures';
import type { Account } from '@/types/account';
import type { SuperannuationFund } from '@/types/superannuation';
import type { FireAgePensionInputs } from '@/types/fire';

const account = (id: string, name: string, accountType: string, isClosed = false) =>
  ({ id, name, accountType, isClosed }) as Account;
const accounts = [
  account('home', 'Our house', 'ASSET'),
  account('car', 'Car', 'ASSET'),
  account('unit', 'Beach unit', 'ASSET'),
  account('unit-loan', 'Beach unit loan', 'MORTGAGE'),
  account('shares', 'Shares', 'INVESTMENT'),
  account('savings', 'Savings', 'SAVINGS'),
  account('old', 'Old account', 'SAVINGS', true),
  account('fund', 'Super fund', 'INVESTMENT'),
  account('fund-cash', 'Super fund cash', 'INVESTMENT'),
];

function show(changes: Partial<FireAgePensionInputs> = {}, linkedOtherAssets: number | null = null, list: Account[] | null = accounts) {
  const base = fireInputsFixture();
  const pension = { ...base.agePension!, ...changes };
  const inputs = {
    ...base,
    people: [{ ...base.people[0], nonSuperAccountIds: ['shares'] }],
    agePension: pension,
  };
  const onChange = vi.fn();
  render(
    <FirePensionAssets
      inputs={inputs}
      pension={pension}
      onChange={onChange}
      accounts={list}
      linkedOtherAssets={linkedOtherAssets}
      superFunds={[{ accountId: 'fund', linkedAccountId: 'fund-cash' } as SuperannuationFund]}
    />,
  );
  return onChange;
}
const homeOptions = () =>
  within(screen.getByLabelText('Main home'))
    .getAllByRole('option')
    .map((o) => o.textContent);

describe('FirePensionAssets', () => {
  it('offers only property as the home', () => {
    const onChange = show({ homeowner: false });
    expect(homeOptions()).toEqual(['Nothing picked', 'Beach unit', 'Car', 'Our house']);
    fireEvent.change(screen.getByLabelText('Main home'), { target: { value: 'home' } });
    expect(onChange).toHaveBeenCalledWith({ homeAccountId: 'home' });
  });

  it('asks about owning a home only while none is picked', () => {
    const onChange = show({ homeAccountId: 'home' });
    expect(screen.queryByRole('switch', { name: 'We own our home' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Main home'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith({ homeAccountId: null });
  });

  it('offers an account in one place only, and names those in none', () => {
    show({ homeAccountId: 'home', exemptAccountIds: ['savings'], otherAssetAccountIds: ['car'] });
    expect(homeOptions()).toEqual(['Nothing picked', 'Our house', 'Beach unit']);
    expect(
      screen.getByText(
        'Not in the assets test yet: Beach unit. Pick each one in a box above.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Loans not taken off: Beach unit loan. Pick one only if it is secured on an asset that counts.',
      ),
    ).toBeInTheDocument();
  });

  it('sends money the plan does not count to People, not to the exempt box', () => {
    show();
    expect(screen.getByText(/^Not counted anywhere yet: Savings, Super fund, Super fund cash\. Pick each one under People/)).toBeInTheDocument();
    // No asset that counts is picked, so no loan could be missing from one.
    expect(screen.queryByText(/^Loans not taken off/)).toBeNull();
  });

  it('offers loans among the assets that count', () => {
    const onChange = show({ otherAssetAccountIds: ['unit'] }, 400000);
    expect(screen.getByText(/^Counts as .*400,?000/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Beach unit/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Beach unit loan' }));
    expect(onChange).toHaveBeenCalledWith({ otherAssetAccountIds: ['unit', 'unit-loan'] });
  });

  it('offers bank and investment money among what counts, but not super funds', () => {
    show({ otherAssetAccountIds: ['unit'] });
    fireEvent.click(screen.getByRole('button', { name: /Beach unit/ }));
    expect(screen.getByRole('checkbox', { name: 'Savings' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Super fund/ })).toBeNull();
    // Already counted through the person who holds it.
    expect(screen.queryByRole('checkbox', { name: 'Shares' })).toBeNull();
  });

  it('says so when the accounts could not be loaded, and keeps the typed amount', () => {
    const onChange = show({}, null, null);
    expect(screen.getByLabelText('Main home')).toBeDisabled();
    const field = screen.getByLabelText('Other assets not in Monize');
    fireEvent.change(field, { target: { value: '15000' } });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenLastCalledWith({ otherAssets: 15000 });
  });
});
