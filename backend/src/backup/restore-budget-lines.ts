import { BackupTables } from "./backup-format";

type Row = Record<string, unknown>;

/** `created_at ASC NULLS LAST, id ASC`, as the migration orders them. */
function olderFirst(a: Row, b: Row): number {
  const left = a.created_at ? String(a.created_at) : null;
  const right = b.created_at ? String(b.created_at) : null;
  if (left !== right) {
    if (left === null) return 1;
    if (right === null) return -1;
    return left < right ? -1 : 1;
  }
  return String(a.id) < String(b.id) ? -1 : 1;
}

/**
 * One budget line per category, replayed on a backup taken before
 * `20261217211528_budget_categories_unique_category.sql`: of each budget's lines
 * for one category the oldest is kept, and the rest are dropped with the rows
 * that reference them (what `ON DELETE CASCADE` did for the live rows).
 *
 * This runs BEFORE the insert, unlike `applyLegacyNormalizations`: the unique
 * index would skip the second line (`ON CONFLICT DO NOTHING`) and its period
 * rows would then fail their foreign key and abort the whole restore.
 */
export function dropDuplicateBudgetLines(tables: BackupTables): BackupTables {
  const lines = tables.budget_categories;
  if (!Array.isArray(lines)) return tables;

  const seen = new Set<string>();
  const dropped = new Set<unknown>();
  for (const line of [...lines].sort(olderFirst)) {
    if (!line.category_id) continue;
    const key = `${String(line.budget_id)}:${String(line.category_id)}`;
    if (seen.has(key)) dropped.add(line.id);
    else seen.add(key);
  }
  if (dropped.size === 0) return tables;

  const without = (rows: Row[] | undefined, column: string) =>
    rows?.filter((row) => !dropped.has(row[column]));
  // `notification_reminders.source_notification_id` is ON DELETE SET NULL: a
  // reminder outlives the notification it came from.
  const droppedNotifications = new Set<unknown>(
    (tables.notifications ?? [])
      .filter((row) => dropped.has(row.budget_category_id))
      .map((row) => row.id),
  );

  return {
    ...tables,
    notification_reminders: tables.notification_reminders?.map((row) =>
      droppedNotifications.has(row.source_notification_id)
        ? { ...row, source_notification_id: null }
        : row,
    ),
    budget_categories: without(lines, "id"),
    budget_period_categories: without(
      tables.budget_period_categories,
      "budget_category_id",
    ),
    notifications: without(tables.notifications, "budget_category_id"),
  };
}
