import { EntityManager } from "typeorm";
import { Category } from "./entities/category.entity";

/**
 * Hide a category and every subcategory under it. Only the flag changes: rows,
 * budgets, rules and settings that name them keep working. Returns the ids this
 * call hid, so its undo leaves those hidden before it alone.
 */
export async function hideCategory(
  m: EntityManager,
  userId: string,
  categoryId: string,
): Promise<string[]> {
  const rows: { id: string }[] | undefined = await m.query(
    `WITH RECURSIVE tree AS (
       SELECT id FROM categories WHERE id = $1 AND user_id = $2
       UNION
       SELECT c.id FROM categories c
         JOIN tree ON c.parent_id = tree.id WHERE c.user_id = $2
     ), hidden AS (
       UPDATE categories SET is_hidden = true
        WHERE NOT is_hidden AND user_id = $2 AND id IN (SELECT id FROM tree)
       RETURNING id
     )
     SELECT id FROM hidden`,
    [categoryId, userId],
  );
  return (rows ?? []).map((row) => row.id);
}

/** Set the flag on exactly these rows: the undo and redo of one hide. */
export async function setCategoriesHidden(
  m: EntityManager,
  userId: string,
  ids: readonly string[],
  hidden: boolean,
): Promise<void> {
  await m.query(
    `UPDATE categories SET is_hidden = $3
      WHERE user_id = $2 AND id = ANY($1::uuid[])`,
    [ids, userId, hidden],
  );
}

/**
 * Unhide a category, every subcategory under it and every parent above it. Also
 * how an undo brings a category back into use.
 */
export async function unhideCategory(
  m: EntityManager,
  userId: string,
  categoryId: string,
): Promise<void> {
  await m.query(
    `WITH RECURSIVE line AS (
       SELECT id, parent_id FROM categories WHERE id = $1 AND user_id = $2
       UNION
       SELECT c.id, c.parent_id FROM categories c
         JOIN line ON line.parent_id = c.id WHERE c.user_id = $2
     ), tree AS (
       SELECT id FROM categories WHERE id = $1 AND user_id = $2
       UNION
       SELECT c.id FROM categories c
         JOIN tree ON c.parent_id = tree.id WHERE c.user_id = $2
     )
     UPDATE categories SET is_hidden = false
      WHERE is_hidden AND user_id = $2
        AND id IN (SELECT id FROM line UNION SELECT id FROM tree)`,
    [categoryId, userId],
  );
}

/** Whether a hidden category under `parentId` already has this name, in any case. */
export async function hiddenNameTaken(
  m: EntityManager,
  userId: string,
  name: string,
  parentId: string | null,
): Promise<boolean> {
  const wanted = name.trim().toLowerCase();
  const hidden =
    (await m.getRepository(Category).find({
      where: { userId, isHidden: true },
      select: ["id", "name", "parentId"],
    })) ?? [];
  return hidden.some(
    (c) =>
      (c.parentId ?? null) === parentId &&
      c.name.trim().toLowerCase() === wanted,
  );
}
