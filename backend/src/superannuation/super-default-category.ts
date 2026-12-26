import { DataSource, IsNull } from "typeorm";
import { CategoriesService } from "../categories/categories.service";
import { CategoryType } from "../categories/category-type.util";
import {
  defaultSubFlags,
  SUPER_PARENT_NAMES,
} from "../categories/default-categories";
import { Category } from "../categories/entities/category.entity";
import { withScopedDb } from "../common/db/scoped-db";

/**
 * Creates a super category under its Superannuation parent of the same type,
 * creating the parent when the owner has none. The subcategory carries its own
 * tax flags, because a parent's flag would reach every child.
 */
export async function createSuperCategory(
  categories: CategoriesService,
  dataSource: DataSource,
  userId: string,
  name: string,
  type: Extract<CategoryType, "income" | "expense">,
): Promise<Category> {
  const parentName = SUPER_PARENT_NAMES[type];
  const parent = await withScopedDb(dataSource, (m) =>
    m.getRepository(Category).findOne({
      where: {
        userId,
        name: parentName,
        parentId: IsNull(),
        categoryType: type,
      },
    }),
  );
  const parentId =
    parent?.id ??
    (
      await categories.create(userId, {
        name: parentName,
        type,
        taxExcluded: false,
        taxDeductible: false,
      })
    ).id;
  const flags = defaultSubFlags(name);
  return categories.create(userId, {
    name,
    type,
    parentId,
    taxExcluded: flags.taxExcluded,
    taxDeductible: flags.taxDeductible,
  });
}
