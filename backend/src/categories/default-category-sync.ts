import { Logger } from "@nestjs/common";
import { I18nService } from "nestjs-i18n";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { lockCategoryOwnerExclusive } from "../common/db/locks";
import { translateInLocale } from "../i18n/translate";
import { resolveUserEmailLocale } from "../i18n/resolve-user-email-locale";
import { UserPreference } from "../users/entities/user-preference.entity";
import { RETIRED_DEFAULT_KEYS } from "./default-categories";
import { planDefaultMoves } from "./default-category-moves";
import { Category } from "./entities/category.entity";
import { DefaultEntry, planDefaultCategories } from "./default-category-plan";

/** The languages a default may have been created in (monizeAUD is English only). */
const NAME_LOCALES = ["en", "en-US", "en-GB"] as const;

/**
 * Mark the person's default categories and add the missing ones. Runs in the
 * caller's transaction, under the exclusive category-owner lock so two runs, or
 * a run and a move, cannot interleave. Idempotent. A person with no category of
 * their own is left for "Import default categories".
 */
export async function syncDefaultCategories(
  m: EntityManager,
  i18n: I18nService,
  userId: string,
): Promise<{ marked: number; created: number }> {
  await lockCategoryOwnerExclusive(m, userId);
  const repo = m.getRepository(Category);
  const existing = await repo.find({
    where: { userId, isSystem: false },
    select: [
      "id",
      "parentId",
      "name",
      "categoryType",
      "defaultKey",
      "isHidden",
    ],
    order: { createdAt: "ASC" },
  });
  if (existing.length === 0) return { marked: 0, created: 0 };

  // A restored backup can bring back a default the catalog has since dropped.
  for (const category of existing) {
    if (category.defaultKey && RETIRED_DEFAULT_KEYS.has(category.defaultKey)) {
      await repo.update(
        { id: category.id, userId },
        {
          // Only a default may be hidden (chk_categories_hidden_is_default).
          defaultKey: null,
          isHidden: false,
        },
      );
    }
  }

  const { moves, releases } = planDefaultMoves(existing);
  for (const id of releases) {
    await repo.update({ id, userId }, { defaultKey: null, isHidden: false });
    // Shown again, so its parent cannot stay hidden.
    const parentId = existing.find((c) => c.id === id)?.parentId;
    if (parentId) {
      await repo.update(
        { id: parentId, userId, isHidden: true },
        { isHidden: false },
      );
    }
  }
  // A moving row already answers for its new entry, so no second one is made.
  const planned = existing.map((c) => {
    const moving = moves.find((m) => m.row.id === c.id);
    if (moving) return { ...c, defaultKey: moving.move.toKey };
    return releases.includes(c.id)
      ? { ...c, defaultKey: null, isHidden: false }
      : c;
  });

  const lang = await resolveUserEmailLocale(
    m.getRepository(UserPreference),
    userId,
  );
  const localized = (entry: DefaultEntry, locale: string): string =>
    translateInLocale(i18n, locale, entry.i18nKey, entry.name);
  const { marks, creates } = planDefaultCategories(planned, (entry) => [
    entry.name,
    ...NAME_LOCALES.map((locale) => localized(entry, locale)),
  ]);

  for (const mark of marks) {
    await repo.update({ id: mark.id, userId }, { defaultKey: mark.key });
  }

  const idByKey = new Map<string, string>(
    planned.flatMap((c) => (c.defaultKey ? [[c.defaultKey, c.id]] : [])),
  );
  for (const mark of marks) idByKey.set(mark.key, mark.id);

  for (const entry of creates) {
    const saved = await repo.save(
      repo.create({
        userId,
        parentId: entry.parentKey ? idByKey.get(entry.parentKey) : null,
        name: localized(entry, lang),
        categoryType: entry.type,
        taxExcluded: entry.taxExcluded,
        taxDeductible: entry.taxDeductible,
        autoSign: entry.autoSign,
        defaultKey: entry.key,
        isHidden: entry.hidden,
      }),
    );
    idByKey.set(entry.key, saved.id);
  }

  for (const { row, move, reparent } of moves) {
    const parentId = reparent ? idByKey.get(move.toParentKey) : undefined;
    // The planner can adopt a renamed parent the move plan could not see, so
    // the place is checked again against the parent actually used.
    const name = row.name.trim().toLowerCase();
    const newName =
      name === move.fromName.toLowerCase() ? move.toName.toLowerCase() : name;
    const occupant = existing.find(
      (c) =>
        c.id !== row.id &&
        c.parentId === parentId &&
        c.name.trim().toLowerCase() === newName,
    );
    const parent = existing.find((c) => c.id === parentId);
    if (
      parentId &&
      (occupant || (parent && parent.categoryType !== row.categoryType))
    ) {
      await repo.update(
        { id: row.id, userId },
        { defaultKey: null, isHidden: false },
      );
      if (occupant && !occupant.defaultKey) {
        await repo.update(
          { id: occupant.id, userId },
          { defaultKey: move.toKey },
        );
      }
      continue;
    }
    const renamed =
      row.name.trim().toLowerCase() !== move.fromName.toLowerCase();
    await repo.update(
      { id: row.id, userId },
      {
        defaultKey: move.toKey,
        ...(parentId ? { parentId } : {}),
        ...(parentId && !renamed ? { name: move.toName } : {}),
      },
    );
    // A subcategory in use cannot sit under a hidden parent.
    if (parentId && !row.isHidden) {
      await repo.update(
        { id: parentId, userId, isHidden: true },
        { isHidden: false },
      );
    }
  }

  return { marked: marks.length, created: creates.length };
}

/**
 * The sync after something else has committed (a restore, an import), in the
 * caller's identity. A failure is logged: it must not turn that into an error,
 * and the next start runs the sync again.
 */
export async function syncDefaultCategoriesAfter(
  dataSource: DataSource,
  i18n: I18nService | undefined,
  userId: string,
  logger: Logger,
): Promise<void> {
  if (!i18n) return;
  try {
    await withScopedDb(dataSource, (m) =>
      syncDefaultCategories(m, i18n, userId),
    );
  } catch (error) {
    logger.error(
      `Default categories were not checked for ${userId}: ${error instanceof Error ? error.message : error}`,
    );
  }
}
