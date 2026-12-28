import { readFileSync } from "fs";
import { join } from "path";
import { DEFAULT_AUTO_SIGN_OFF_KEYS } from "./default-categories";
import { MOVED_DEFAULTS } from "./default-category-moves";
import { allDefaultEntries } from "./default-category-plan";

describe("default categories with Automatic sign off", () => {
  const entries = allDefaultEntries();

  it("names only defaults the catalog has", () => {
    const keys = new Set(entries.map((e) => e.key));
    expect([...DEFAULT_AUTO_SIGN_OFF_KEYS].filter((k) => !keys.has(k))).toEqual(
      [],
    );
  });

  it("creates those off and leaves the rest to inherit", () => {
    const off = entries.filter((e) => e.autoSign === false).map((e) => e.key);
    expect(off.sort()).toEqual([...DEFAULT_AUTO_SIGN_OFF_KEYS].sort());
    expect(entries.find((e) => e.key === "food")?.autoSign).toBeNull();
  });

  it("gives existing books the same list, old places included", () => {
    const sql = readFileSync(
      join(
        __dirname,
        "../../../database/migrations/20261228030000_default_categories_auto_sign_off.sql",
      ),
      "utf8",
    );
    const listed = [...sql.matchAll(/'([A-Za-z.]+)'/g)].map((m) => m[1]);
    // A rename under the same parent already inherits from it, so the applied
    // migration has nothing to set for it.
    const oldPlaces = MOVED_DEFAULTS.filter(
      (m) =>
        m.fromParentKey !== m.toParentKey &&
        (DEFAULT_AUTO_SIGN_OFF_KEYS.has(m.toKey.split(".")[0]) ||
          DEFAULT_AUTO_SIGN_OFF_KEYS.has(m.toKey)),
    ).map((m) => m.fromKey);
    expect(listed.sort()).toEqual(
      [...DEFAULT_AUTO_SIGN_OFF_KEYS, ...oldPlaces].sort(),
    );
    expect(sql).toContain("auto_sign IS NULL");
  });
});
