import { categoryTypeOf } from '@/lib/category-type';
import type { Category } from '@/types/category';
import type { HouseholdMember } from '@/types/household-member';

/**
 * The person each category's income or expense belongs to, by category id
 * (docs/specs/household-members.md): its own, else its nearest ancestor's.
 * A transfer, or a category the Tax Summary leaves out (itself or through an
 * ancestor), has none, as on the category form. Categories with no person are
 * absent from the map.
 */
export function categoryOwnerNames(
  categories: readonly Category[],
  members: readonly HouseholdMember[],
): Map<string, string> {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const memberNames = new Map(members.map((m) => [m.id, m.name]));
  const owners = new Map<string, string>();

  for (const category of categories) {
    if (categoryTypeOf(category) === 'transfer') continue;
    const seen = new Set<string>();
    let current: Category | undefined = category;
    let memberId: string | null = null;
    let excluded = false;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      memberId = memberId ?? current.householdMemberId ?? null;
      excluded = excluded || !!current.taxExcluded;
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    const name = memberId ? memberNames.get(memberId) : undefined;
    if (!excluded && name !== undefined) owners.set(category.id, name);
  }
  return owners;
}
