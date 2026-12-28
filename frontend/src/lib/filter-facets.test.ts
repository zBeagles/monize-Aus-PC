import { describe, it, expect } from 'vitest';
import { narrowCategoryOptions, narrowOptions } from './filter-facets';
import { buildCategoryFilterOptions } from './categoryUtils';
import type { Category } from '@/types/category';

const category = (id: string, parentId: string | null = null, isIncome = false) =>
  ({ id, name: id, parentId, isIncome, categoryType: isIncome ? 'income' : 'expense' }) as unknown as Category;

const categories = [category('food'), category('dining', 'food'), category('salary', null, true)];
const labels = {
  uncategorized: 'Uncategorized',
  transfer: 'Transfers',
  income: 'All income',
  expense: 'All expenses',
  only: (name: string) => `${name} only`,
};
const options = buildCategoryFilterOptions(categories, labels);

const values = (list: typeof options): string[] =>
  list.flatMap((o) => [o.value, ...values(o.children ?? [])]);

const facets = { categoryIds: [] as string[], uncategorized: false, transfer: false };

describe('narrowOptions', () => {
  it('keeps applicable and selected values only', () => {
    const list = ['a', 'b', 'c'].map((value) => ({ value, label: value }));
    expect(narrowOptions(list, ['a'], ['c']).map((o) => o.value)).toEqual(['a', 'c']);
  });
});

describe('narrowCategoryOptions', () => {
  it('keeps a parent for a used child, without offering "parent only"', () => {
    const result = narrowCategoryOptions(options, categories, { ...facets, categoryIds: ['dining'] }, []);
    expect(values(result)).toEqual(['expense', 'food', 'dining']);
  });

  it('offers "parent only" when the parent itself is used beside a child', () => {
    const result = narrowCategoryOptions(options, categories, { ...facets, categoryIds: ['food', 'dining'] }, []);
    expect(values(result)).toEqual(['expense', 'food', 'only:food', 'dining']);
  });

  it('keeps pseudo choices that apply and whatever is already selected', () => {
    const result = narrowCategoryOptions(options, categories, { ...facets, uncategorized: true }, ['salary']);
    expect(values(result)).toEqual(['uncategorized', 'salary']);
  });

  it('keeps a ticked "parent only" when no sub-category is left', () => {
    const used = narrowCategoryOptions(options, categories, { ...facets, categoryIds: ['food'] }, ['only:food']);
    expect(values(used)).toEqual(['expense', 'food', 'only:food']);
    const none = narrowCategoryOptions(options, categories, facets, ['only:food']);
    expect(values(none)).toEqual(['food', 'only:food']);
  });

  it('marks a parent partial when a sub-category is hidden', () => {
    const more = [...categories, category('groceries', 'food')];
    const tree = buildCategoryFilterOptions(more, labels);
    const [, food] = narrowCategoryOptions(tree, more, { ...facets, categoryIds: ['dining'] }, []);
    expect(food.partial).toBe(true);
  });
});
