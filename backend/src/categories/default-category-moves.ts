/**
 * Defaults the catalog has moved under another parent
 * (docs/specs/default-categories.md). Pure: the writing is
 * `default-category-sync.ts`.
 */
import { ExistingCategory } from "./default-category-plan";

export interface MovedDefault {
  fromKey: string;
  toKey: string;
  toParentKey: string;
  fromName: string;
  toName: string;
  /** The new parent's catalog name, to find one not yet marked. */
  toParentName: string;
}

export const MOVED_DEFAULTS: readonly MovedDefault[] = [
  {
    fromKey: "insurance.sub.automobile",
    toKey: "automobile.sub.insurance",
    toParentKey: "automobile",
    toParentName: "Automobile",
    fromName: "Automobile",
    toName: "Insurance",
  },
  {
    fromKey: "insurance.sub.disability",
    toKey: "healthcare.sub.disability",
    toParentKey: "healthcare",
    toParentName: "Healthcare",
    fromName: "Disability",
    toName: "Disability",
  },
  {
    fromKey: "insurance.sub.health",
    toKey: "healthcare.sub.health",
    toParentKey: "healthcare",
    toParentName: "Healthcare",
    fromName: "Health",
    toName: "Health",
  },
];

export interface DefaultMovePlan {
  /** Rows to re-key, and to file under their new parent when `reparent`. */
  moves: {
    row: ExistingCategory;
    move: MovedDefault;
    reparent: boolean;
  }[];
  /** Rows that cannot move; they stay where they are as the owner's own. */
  releases: string[];
}

const fold = (name: string): string => name.trim().toLowerCase();

/** The default of `key`, or else the unmarked top-level category of `name`. */
function parentOf(
  existing: readonly ExistingCategory[],
  key: string,
  name: string,
): ExistingCategory | undefined {
  return (
    existing.find((c) => c.defaultKey === key) ??
    existing.find(
      (c) => !c.defaultKey && !c.parentId && fold(c.name) === fold(name),
    )
  );
}

/**
 * A row is at the old place when it carries the old key, or (a backup from
 * before defaults were marked) sits unmarked under Insurance by its old name.
 * A marked row its owner has filed elsewhere is re-keyed and left there.
 */
export function planDefaultMoves(
  existing: readonly ExistingCategory[],
): DefaultMovePlan {
  const insurance = parentOf(existing, "insurance", "Insurance");
  const plan: DefaultMovePlan = { moves: [], releases: [] };

  for (const move of MOVED_DEFAULTS) {
    const taken = existing.some((c) => c.defaultKey === move.toKey);
    const row =
      existing.find((c) => c.defaultKey === move.fromKey) ??
      (taken || !insurance
        ? undefined
        : existing.find(
            (c) =>
              !c.defaultKey &&
              c.parentId === insurance.id &&
              fold(c.name) === fold(move.fromName),
          ));
    if (!row) continue;
    if (taken) {
      plan.releases.push(row.id);
      continue;
    }
    if (row.parentId !== (insurance?.id ?? null)) {
      plan.moves.push({ row, move, reparent: false });
      continue;
    }

    const parent = parentOf(existing, move.toParentKey, move.toParentName);
    const name =
      fold(row.name) === fold(move.fromName) ? move.toName : row.name;
    const clash =
      parent !== undefined &&
      (parent.categoryType !== row.categoryType ||
        existing.some(
          (c) =>
            c.id !== row.id &&
            c.parentId === parent.id &&
            fold(c.name) === fold(name),
        ));
    if (clash) {
      if (row.defaultKey) plan.releases.push(row.id);
      continue;
    }
    plan.moves.push({ row, move, reparent: true });
  }
  return plan;
}
