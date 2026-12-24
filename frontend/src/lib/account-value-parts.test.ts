import { describe, it, expect } from 'vitest';
import { accountValueParts } from './account-value-parts';

describe('accountValueParts', () => {
  const account = { cashBalance: 101000, totalMarketValue: 0, totalCostBasis: 0 };

  it('counts a statement balance as invested, at the money put in', () => {
    expect(accountValueParts({ ...account, statementCapital: 100000 })).toEqual({
      holdings: 101000,
      cash: 0,
      costBasis: 100000,
    });
  });

  it.each([null, undefined])('keeps ordinary cash as cash (%s)', (statementCapital) => {
    expect(accountValueParts({ ...account, statementCapital })).toEqual({
      holdings: 0,
      cash: 101000,
      costBasis: 0,
    });
  });
});
