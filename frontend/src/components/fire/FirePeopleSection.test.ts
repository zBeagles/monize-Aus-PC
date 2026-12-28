import { describe, it, expect } from 'vitest';
import { accountOptions, boxFilter, fundAccountIds } from './FirePeopleSection';
import type { Account } from '@/types/account';
import type { SuperannuationFund } from '@/types/superannuation';

const account = (id: string, name: string, extra: Partial<Account> = {}) =>
  ({ id, name, accountType: 'INVESTMENT', isClosed: false, ...extra }) as Account;

describe('accountOptions', () => {
  const accounts = [
    account('a', 'Aussie shares'),
    account('b', 'Bank savings', { accountType: 'SAVINGS' }),
    account('c', 'Card', { accountType: 'CREDIT_CARD' }),
    account('z', 'Zed super'),
  ];

  it('lists what is picked first, then the rest after a rule', () => {
    const options = accountOptions(accounts, ['z'], 'Gone');
    expect(options.map((o) => o.label)).toEqual(['Zed super', 'Aussie shares', 'Bank savings']);
    expect(options[0].separatorAfter).toBe(true);
    expect(options.slice(1).some((o) => o.separatorAfter)).toBe(false);
  });

  it('keeps a picked account Monize no longer has, so it can be taken off', () => {
    const options = accountOptions(accounts, ['a', 'deleted-id'], 'Gone');
    expect(options.slice(0, 2)).toEqual([
      { value: 'a', label: 'Aussie shares' },
      { value: 'deleted-id', label: 'Gone', separatorAfter: true },
    ]);
  });

  it('draws no rule when nothing is picked', () => {
    const options = accountOptions(accounts, [], 'Gone');
    expect(options.map((o) => o.label)).toEqual(['Aussie shares', 'Bank savings', 'Zed super']);
    expect(options.some((o) => o.separatorAfter)).toBe(false);
  });

  it('offers only the accounts the box allows, but keeps a picked one', () => {
    const inBox = (a: Account) => a.id === 'z';
    expect(accountOptions(accounts, [], 'Gone', undefined, inBox).map((o) => o.value)).toEqual(['z']);
    // A pick outside the box stays listed, so it can be unticked.
    const options = accountOptions(accounts, ['a'], 'Gone', undefined, inBox);
    expect(options.map((o) => o.value)).toEqual(['a', 'z']);
  });

  it('offers a fund and its paired cash account in the super box only', () => {
    const { fundIds, cashIds } = fundAccountIds([
      { accountId: 'z', linkedAccountId: 'b' } as SuperannuationFund,
    ]);
    const superBox = boxFilter('super', fundIds, cashIds);
    const outsideBox = boxFilter('nonSuper', fundIds, cashIds);
    expect(accountOptions(accounts, [], 'Gone', undefined, superBox).map((o) => o.value)).toEqual(['b', 'z']);
    // The paired cash account and the fund are both left out of the outside-super box.
    expect(accountOptions(accounts, [], 'Gone', undefined, outsideBox).map((o) => o.value)).toEqual(['a']);
    // A saved pick in the wrong box stays listed, so it can be unticked.
    expect(accountOptions(accounts, ['z'], 'Gone', undefined, outsideBox).map((o) => o.value)).toEqual(['z', 'a']);
  });
});

describe('fundAccountIds', () => {
  const fund = (accountId: string, linkedAccountId: string | null) =>
    ({ accountId, linkedAccountId }) as SuperannuationFund;

  it('splits a fund into its investment account and its paired cash account', () => {
    const { fundIds, cashIds } = fundAccountIds([fund('f1', 'c1'), fund('f2', null)]);
    expect([...fundIds].sort()).toEqual(['f1', 'f2']);
    expect([...cashIds]).toEqual(['c1']);
  });

  it('is empty when there are no funds', () => {
    const { fundIds, cashIds } = fundAccountIds([]);
    expect(fundIds.size).toBe(0);
    expect(cashIds.size).toBe(0);
  });
});
