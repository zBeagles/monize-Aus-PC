/**
 * Defaults the catalog has moved under another parent
 * (docs/specs/default-categories.md). Pure: the writing is
 * `default-category-sync.ts`.
 */
import { ExistingCategory } from "./default-category-plan";

export interface MovedDefault {
  fromKey: string;
  toKey: string;
  fromParentKey: string;
  /** The old parent's catalog name, to find one not yet marked. */
  fromParentName: string;
  toParentKey: string;
  fromName: string;
  toName: string;
  /** The new parent's catalog name, to find one not yet marked. */
  toParentName: string;
}

export const MOVED_DEFAULTS: readonly MovedDefault[] = [
  {
    fromKey: "insurance.sub.automobile",
    fromParentKey: "insurance",
    fromParentName: "Insurance",
    toKey: "automobile.sub.insurance",
    toParentKey: "automobile",
    toParentName: "Automobile",
    fromName: "Automobile",
    toName: "Insurance",
  },
  {
    fromKey: "insurance.sub.disability",
    fromParentKey: "insurance",
    fromParentName: "Insurance",
    toKey: "healthcare.sub.disability",
    toParentKey: "healthcare",
    toParentName: "Healthcare",
    fromName: "Disability",
    toName: "Disability",
  },
  {
    fromKey: "insurance.sub.health",
    fromParentKey: "insurance",
    fromParentName: "Insurance",
    toKey: "healthcare.sub.insurance",
    toParentKey: "healthcare",
    toParentName: "Healthcare",
    fromName: "Health",
    toName: "Insurance",
  },
  {
    fromKey: "healthcare.sub.health",
    fromParentKey: "healthcare",
    fromParentName: "Healthcare",
    toKey: "healthcare.sub.insurance",
    toParentKey: "healthcare",
    toParentName: "Healthcare",
    fromName: "Health",
    toName: "Insurance",
  },
  {
    fromKey: "bills.sub.streamingServices",
    fromParentKey: "bills",
    fromParentName: "Bills",
    toKey: "leisure.sub.tvStreamingService",
    toParentKey: "leisure",
    toParentName: "Leisure",
    fromName: "Streaming Services",
    toName: "TV Streaming Service",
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
 * before defaults were marked) sits unmarked under its old parent by its old name.
 * A marked row its owner has filed elsewhere is re-keyed and left there.
 */
export function planDefaultMoves(
  existing: readonly ExistingCategory[],
): DefaultMovePlan {
  const plan: DefaultMovePlan = { moves: [], releases: [] };

  // Two old places can lead to one entry; only one row may claim it.
  const claimed = new Set<string>();
  for (const move of MOVED_DEFAULTS) {
    const taken =
      claimed.has(move.toKey) ||
      existing.some((c) => c.defaultKey === move.toKey);
    const oldParent = parentOf(
      existing,
      move.fromParentKey,
      move.fromParentName,
    );
    const row =
      existing.find((c) => c.defaultKey === move.fromKey) ??
      (taken || !oldParent
        ? undefined
        : existing.find(
            (c) =>
              !c.defaultKey &&
              c.parentId === oldParent.id &&
              fold(c.name) === fold(move.fromName),
          ));
    if (!row) continue;
    if (taken) {
      plan.releases.push(row.id);
      continue;
    }
    if (row.parentId !== (oldParent?.id ?? null)) {
      claimed.add(move.toKey);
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
    claimed.add(move.toKey);
    plan.moves.push({ row, move, reparent: true });
  }
  return plan;
}
