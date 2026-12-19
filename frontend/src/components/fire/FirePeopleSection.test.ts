import { describe, it, expect } from 'vitest';
import { accountOptions } from './FirePeopleSection';
import type { Account } from '@/types/account';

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
});
