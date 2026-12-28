import { describe, it, expect } from 'vitest';
import { billsFilterFacets, EMPTY_BILLS_FILTER_STATE } from './bills-filters';

describe('billsFilterFacets', () => {
  it('takes each list from the schedules matching every other filter', () => {
    const scheduled = [
      { name: 'a', accountId: 'x', payeeId: 'p1', categoryId: 'c1', splits: [] },
      { name: 'b', accountId: 'y', payeeId: 'p2', categoryId: null, splits: [] },
    ] as unknown as Parameters<typeof billsFilterFacets>[0];
    const facets = billsFilterFacets(scheduled, {
      ...EMPTY_BILLS_FILTER_STATE,
      selectedAccountIds: ['x'],
    });
    expect(facets.accountIds).toEqual(['x', 'y']);
    expect(facets.payeeIds).toEqual(['p1']);
    expect(facets.categoryIds).toEqual(['c1']);
    expect(facets.uncategorized).toBe(false);
  });
});
