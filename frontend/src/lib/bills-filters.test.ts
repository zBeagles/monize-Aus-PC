import { describe, it, expect } from 'vitest';
import { billsFilterFacets, filterScheduledTransactions, EMPTY_BILLS_FILTER_STATE } from './bills-filters';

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

describe('a parent category on Bills', () => {
  const scheduled = [
    { name: 'a', categoryId: 'food' },
    { name: 'b', categoryId: 'dining' },
  ] as unknown as Parameters<typeof filterScheduledTransactions>[0];
  const categories = [
    { id: 'food', parentId: null },
    { id: 'dining', parentId: 'food' },
  ] as unknown as Parameters<typeof filterScheduledTransactions>[2] & object;
  const names = (id: string) =>
    filterScheduledTransactions(
      scheduled,
      { ...EMPTY_BILLS_FILTER_STATE, selectedCategoryIds: [id] },
      categories,
    ).map((t) => t.name);

  it('takes in its sub-categories unless ticked as "only"', () => {
    expect(names('food')).toEqual(['a', 'b']);
    expect(names('only:food')).toEqual(['a']);
  });
});
