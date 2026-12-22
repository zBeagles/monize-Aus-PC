import type { Category } from '@/types/category';

export type CategoryTaxFlag = 'taxDeductible' | 'taxExcluded';

/**
 * The nearest category, starting at `category` itself and walking up its
 * parents, that has `flag` set. The Tax Summary counts a category as flagged
 * when it or any ancestor is, so the form and the list both ask this.
 */
export function findTaxFlagSource(
  categories: readonly Category[],
  category: Category | null | undefined,
  flag: CategoryTaxFlag,
): Category | null {
  const seen = new Set<string>();
  let current = category ?? null;
  while (current && !seen.has(current.id)) {
    if (current[flag]) return current;
    seen.add(current.id);
    const parentId: string | null = current.parentId;
    current = parentId ? (categories.find((c) => c.id === parentId) ?? null) : null;
  }
  return null;
}
