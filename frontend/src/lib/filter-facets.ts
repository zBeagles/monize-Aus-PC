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

  const narrow = (list: MultiSelectOption[]): MultiSelectOption[] =>
    list.flatMap((option) => {
      const children = option.children ? narrow(option.children) : [];
      const isOnly = option.value.startsWith(CATEGORY_ONLY_PREFIX);
      const keep =
        picked.has(option.value) ||
        isPseudoApplicable(option.value) ||
        used.has(bareCategoryFilterId(option.value)) ||
        children.some((child) => !child.value.startsWith(CATEGORY_ONLY_PREFIX));
      // "<parent> only" means nothing once no sub-category is left beside it.
      if (
        !keep ||
        (isOnly &&
          !picked.has(option.value) &&
          !used.has(bareCategoryFilterId(option.value)))
      ) {
        return [];
      }
      const hasChildren = children.some(
        (child) => !child.value.startsWith(CATEGORY_ONLY_PREFIX),
      );
      return [{ ...option, children: hasChildren ? children : undefined }];
    });

  // The builder lists the pseudo-ids and the top level flat; children nest.
  return narrow(options);
}
