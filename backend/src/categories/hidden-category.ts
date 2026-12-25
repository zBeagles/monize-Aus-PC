import { EntityManager } from "typeorm";
import { Category } from "./entities/category.entity";

/**
 * Unhide a category and every hidden category above it. Also how an import, or
 * an undo, that files a row under a hidden default brings it back into use.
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
     )
     UPDATE categories SET is_hidden = false
      WHERE is_hidden AND user_id = $2 AND id IN (SELECT id FROM line)`,
    [categoryId, userId],
  );
}

const SUPER_ROLE_COLUMNS = [
  "employer_category_id",
  "salary_sacrifice_category_id",
  "personal_concessional_category_id",
  "non_concessional_category_id",
  "fees_category_id",
  "insurance_category_id",
  "tax_category_id",
] as const;

/** Stop counting a category as any super fund role, as deleting it would. */
export async function clearSuperRoleCategory(
  m: EntityManager,
  userId: string,
  categoryId: string,
): Promise<void> {
  for (const column of SUPER_ROLE_COLUMNS) {
    await m.query(
      `UPDATE superannuation_settings SET ${column} = NULL
        WHERE user_id = $1 AND ${column} = $2`,
      [userId, categoryId],
    );
  }
}

/** Whether a hidden default under `parentId` already has this name, in any case. */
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

/** What a delete's foreign keys and `remove()` clear, for a category being hidden. */
export async function clearHiddenPreferences(
  m: EntityManager,
  userId: string,
  categoryId: string,
): Promise<void> {
  await m.query(
    `UPDATE payees SET default_category_id = NULL
      WHERE user_id = $1 AND default_category_id = $2`,
    [userId, categoryId],
  );
  await clearSuperRoleCategory(m, userId, categoryId);
}
