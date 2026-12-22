/**
 * Effective auto-sign per category: a category's own explicit value wins;
 * otherwise the nearest ancestor's explicit value; a root with none behaves
 * as on. Unlike the type, a category's own `autoSign` is never rewritten to
 * match an ancestor -- only this computed value is inherited.
 *
 * Every payload a category picker signs amounts from carries the result: the
 * client reads an absent value as on, which overrides a switched-off setting.
 */
export function withEffectiveAutoSign<
  T extends { id: string; parentId: string | null; autoSign: boolean | null },
>(categories: T[]): (T & { effectiveAutoSign: boolean })[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const resolved = new Map<string, boolean>();

  const resolve = (cat: T): boolean => {
    if (resolved.has(cat.id)) return resolved.get(cat.id)!;
    if (cat.autoSign !== null) {
      resolved.set(cat.id, cat.autoSign);
      return cat.autoSign;
    }
    const parent = cat.parentId ? categoryMap.get(cat.parentId) : undefined;
    const value = parent ? resolve(parent) : true;
    resolved.set(cat.id, value);
    return value;
  };

  return categories.map((cat) => ({
    ...cat,
    effectiveAutoSign: resolve(cat),
  }));
}
