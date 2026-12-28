import type { MultiSelectOption } from "@/components/ui/MultiSelect";
import type { Category } from "@/types/category";
import {
  bareCategoryFilterId,
  CATEGORY_ONLY_PREFIX,
} from "@/lib/categoryUtils";
import { categoryTypeOrUndefined } from "@/lib/category-type";

/** What each register picker can still offer (`GET /transactions/filter-facets`). */
export interface RegisterFilterFacets {
  accountIds: string[];
  payeeIds: string[];
  categoryIds: string[];
  uncategorized: boolean;
  transfer: boolean;
  tagIds: string[];
  tagKeyTagIds: string[];
  statuses: string[];
  originalCurrencyCodes: string[];
}

/**
 * The options whose value the other filters leave, plus every selected one so
 * it can still be unticked.
 */
export function narrowOptions(
  options: MultiSelectOption[],
  applicable: Iterable<string>,
  selected: readonly string[],
): MultiSelectOption[] {
  const keep = new Set([...applicable, ...selected]);
  return options.filter((option) => keep.has(option.value));
}

/**
 * The category tree narrowed the same way: a category stays when a row uses it
 * or one below it, and "<parent> only" stays when a row uses the parent itself.
 */
export function narrowCategoryOptions(
  options: MultiSelectOption[],
  categories: Category[],
  facets: Pick<
    RegisterFilterFacets,
    "categoryIds" | "uncategorized" | "transfer"
  >,
  selected: readonly string[],
): MultiSelectOption[] {
  const used = new Set(facets.categoryIds);
  const picked = new Set(selected);
  const usedTypes = new Set(
    categories
      .filter((c) => used.has(c.id))
      .map((c) => categoryTypeOrUndefined(c)),
  );
  const isPseudoApplicable = (value: string) =>
    (value === "uncategorized" && facets.uncategorized) ||
    (value === "transfer" && facets.transfer) ||
    ((value === "income" || value === "expense") && usedTypes.has(value));

  const isOnly = (option: MultiSelectOption) => option.value.startsWith(CATEGORY_ONLY_PREFIX);
  const isReal = (option: MultiSelectOption) => !isOnly(option);

  const narrow = (list: MultiSelectOption[]): MultiSelectOption[] =>
    list.flatMap((option) => {
      const all = option.children ?? [];
      const children = narrow(all);
      const keep =
        picked.has(option.value) ||
        isPseudoApplicable(option.value) ||
        used.has(bareCategoryFilterId(option.value)) ||
        children.length > 0;
      if (!keep) return [];
      // "<parent> only" stands beside a sub-category, or while it is ticked.
      const shown = children.some((child) => isReal(child) || picked.has(child.value))
        ? children
        : [];
      const partial = shown.filter(isReal).length < all.filter(isReal).length;
      return [
        {
          ...option,
          children: shown.length > 0 ? shown : undefined,
          ...(partial && shown.length > 0 ? { partial } : {}),
        },
      ];
    });

  // The builder lists the pseudo-ids and the top level flat; children nest.
  return narrow(options);
}
