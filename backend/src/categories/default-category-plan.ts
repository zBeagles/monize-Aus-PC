/**
 * Which of a person's categories are the default ones, and which defaults they
 * are missing (docs/specs/default-categories.md). Pure: the writing is
 * `default-category-sync.ts`.
 */
import { getDefaultCategories } from "./country-category-additions";
import {
  DEFAULT_CATEGORY_COUNTRY_CODES,
  DefaultCategoryCountry,
} from "./country-category-additions";
import {
  DefaultCategorySet,
  defaultAutoSign,
  defaultTaxDeductible,
  defaultTaxExcluded,
} from "./default-categories";
import {
  defaultCategoryNameKey,
  defaultSubcategoryNameKey,
} from "./default-category-i18n";
import { CategoryType } from "./category-type.util";
import { MOVED_DEFAULTS } from "./default-category-moves";

export interface DefaultEntry {
  /** Stored in `categories.default_key`. */
  key: string;
  parentKey: string | null;
  type: CategoryType;
  /** English source name. */
  name: string;
  /** Catalog key the name translates from. */
  i18nKey: string;
  /** In the country-neutral catalog, so every book gets it. */
  generic: boolean;
  taxExcluded: boolean;
  taxDeductible: boolean;
  autoSign: false | null;
}

const PREFIX = "categories.defaults.";

/** `categories.defaults.food.sub.groceries` -> `food.sub.groceries`. */
export function defaultKeyOf(i18nKey: string): string {
  return i18nKey.slice(PREFIX.length).replace(/\.name$/, "");
}

function entriesOf(set: DefaultCategorySet, generic: boolean): DefaultEntry[] {
  const branches = [
    ["income", set.income],
    ["expense", set.expense],
    ["transfer", set.transfer],
  ] as const;
  return branches.flatMap(([type, definitions]) =>
    definitions.flatMap((cat) => {
      const i18nKey = defaultCategoryNameKey(cat.name);
      const parent: DefaultEntry = {
        key: defaultKeyOf(i18nKey),
        parentKey: null,
        type,
        name: cat.name,
        i18nKey,
        generic,
        taxExcluded: defaultTaxExcluded(type, cat.name),
        taxDeductible: defaultTaxDeductible(type, cat.name),
        autoSign: defaultAutoSign(defaultKeyOf(i18nKey)),
      };
      return [
        parent,
        ...cat.subcategories.map((sub): DefaultEntry => {
          const subKey = defaultSubcategoryNameKey(cat.name, sub);
          const flags = cat.subFlags?.[sub];
          return {
            key: defaultKeyOf(subKey),
            parentKey: parent.key,
            type,
            name: sub,
            i18nKey: subKey,
            generic,
            taxExcluded: flags?.taxExcluded ?? false,
            taxDeductible: flags?.taxDeductible ?? false,
            autoSign: defaultAutoSign(defaultKeyOf(subKey)),
          };
        }),
      ];
    }),
  );
}

/** Every default any catalog can create, the generic ones first; parents before children. */
export function allDefaultEntries(): DefaultEntry[] {
  const byKey = new Map<string, DefaultEntry>();
  const countries: (DefaultCategoryCountry | undefined)[] = [
    undefined,
    ...DEFAULT_CATEGORY_COUNTRY_CODES,
  ];
  for (const country of countries) {
    for (const entry of entriesOf(getDefaultCategories(country), !country)) {
      if (!byKey.has(entry.key)) byKey.set(entry.key, entry);
    }
  }
  return [...byKey.values()];
}

export interface ExistingCategory {
  id: string;
  parentId: string | null;
  name: string;
  categoryType: CategoryType;
  defaultKey?: string | null;
  isHidden?: boolean;
}

export interface DefaultCategoryPlan {
  /** Existing categories that are a default and are not yet marked as one. */
  marks: { id: string; key: string }[];
  /** Missing generic defaults; a child after its parent. */
  creates: (DefaultEntry & { hidden: boolean })[];
}

const fold = (name: string): string => name.trim().toLowerCase();

/**
 * A category already marked keeps its entry whatever it is now called. Failing
 * that, an entry adopts the unmarked category of its name (any spelling in
 * `namesOf`) under its own parent. Then, for one renamed or moved: a parent
 * entry adopts the category holding most of its default subcategories, and an
 * entry whose name the catalog uses once adopts that name wherever it is.
 */
export function planDefaultCategories(
  existing: readonly ExistingCategory[],
  namesOf: (entry: DefaultEntry) => readonly string[],
): DefaultCategoryPlan {
  const entries = allDefaultEntries();
  const byId = new Map(existing.map((c) => [c.id, c]));
  const idByKey = new Map<string, string>();
  const taken = new Set<string>();
  for (const category of existing) {
    if (category.defaultKey) {
      idByKey.set(category.defaultKey, category.id);
      taken.add(category.id);
    }
  }

  const nameUses = new Map<string, number>();
  const childrenOfEntry = new Map<string, DefaultEntry[]>();
  for (const entry of entries) {
    nameUses.set(fold(entry.name), (nameUses.get(fold(entry.name)) ?? 0) + 1);
    if (entry.parentKey) {
      childrenOfEntry.set(entry.parentKey, [
        ...(childrenOfEntry.get(entry.parentKey) ?? []),
        entry,
      ]);
    }
  }

  // A name a moved default used to share stays ambiguous: an old book still has it.
  for (const move of MOVED_DEFAULTS) {
    const name = fold(move.fromName);
    nameUses.set(name, (nameUses.get(name) ?? 0) + 1);
  }

  const marks: { id: string; key: string }[] = [];
  const creates: (DefaultEntry & { hidden: boolean })[] = [];
  const creating = new Set<string>();
  const hiddenCreates = new Set<string>();

  /** The unmarked category that holds most of a parent entry's children. */
  const holderOfChildren = (
    entry: DefaultEntry,
    free: readonly ExistingCategory[],
  ): ExistingCategory | undefined => {
    const wanted = childrenOfEntry.get(entry.key) ?? [];
    if (wanted.length === 0) return undefined;
    const names = new Set(wanted.flatMap((e) => namesOf(e).map(fold)));
    const scored = free
      .filter((c) => c.categoryType === entry.type)
      .map((c) => ({
        category: c,
        score: existing.filter(
          (child) => child.parentId === c.id && names.has(fold(child.name)),
        ).length,
      }))
      // Two at least, and half of them: one shared "Other" proves nothing.
      .filter((s) => s.score >= 2 && s.score * 2 >= wanted.length)
      .sort((a, b) => b.score - a.score);
    return scored[0]?.category;
  };

  for (const entry of entries) {
    if (idByKey.has(entry.key)) continue;
    const names = new Set(namesOf(entry).map(fold));
    const unmarked = existing.filter((c) => !taken.has(c.id));
    const free = unmarked.filter((c) => names.has(fold(c.name)));
    const parentId = entry.parentKey
      ? (idByKey.get(entry.parentKey) ?? null)
      : null;
    // A child of a parent about to be created cannot exist under it yet.
    const siblings =
      entry.parentKey && !parentId
        ? []
        : free.filter((c) => c.parentId === parentId);
    let match: ExistingCategory | undefined =
      siblings.find((c) => c.categoryType === entry.type) ?? siblings[0];
    if (!match && !entry.parentKey) {
      match = holderOfChildren(entry, unmarked);
    }
    if (!match && nameUses.get(fold(entry.name)) === 1) {
      const elsewhere = free.filter((c) => c.categoryType === entry.type);
      if (elsewhere.length === 1) match = elsewhere[0];
    }
    if (match) {
      taken.add(match.id);
      idByKey.set(entry.key, match.id);
      marks.push({ id: match.id, key: entry.key });
      continue;
    }
    if (!entry.generic) continue;
    let hidden = false;
    if (entry.parentKey) {
      const parent = parentId ? byId.get(parentId) : undefined;
      if (!parent && !creating.has(entry.parentKey)) continue;
      // The database gives a child its parent's type, so one adopted under
      // another type gets no new children.
      if (parent && parent.categoryType !== entry.type) continue;
      // Under a hidden parent, a new subcategory arrives hidden too.
      hidden = parent?.isHidden === true || hiddenCreates.has(entry.parentKey);
    }
    creating.add(entry.key);
    if (hidden) hiddenCreates.add(entry.key);
    creates.push({ ...entry, hidden });
  }

  return { marks, creates };
}
