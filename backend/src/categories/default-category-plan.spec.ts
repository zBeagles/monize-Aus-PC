import {
  allDefaultEntries,
  ExistingCategory,
  planDefaultCategories,
} from "./default-category-plan";

const plan = (existing: ExistingCategory[]) =>
  planDefaultCategories(existing, (entry) => [entry.name]);

const cat = (
  id: string,
  name: string,
  over: Partial<ExistingCategory> = {},
): ExistingCategory => ({
  id,
  name,
  parentId: null,
  categoryType: "expense",
  ...over,
});

const generic = allDefaultEntries().filter((e) => e.generic);

describe("planDefaultCategories", () => {
  it("gives a book with one category of its own every generic default", () => {
    const { marks, creates } = plan([cat("a", "My own thing")]);
    expect(marks).toEqual([]);
    expect(creates).toEqual(generic.map((e) => ({ ...e, hidden: false })));
    expect(creates.map((e) => e.key)).toContain("interestExpense");
  });

  it("lists a parent before its subcategories", () => {
    const seen = new Set<string>();
    for (const entry of allDefaultEntries()) {
      if (entry.parentKey) expect(seen.has(entry.parentKey)).toBe(true);
      seen.add(entry.key);
    }
  });

  it("adopts a category of the same name, ignoring case, instead of adding one", () => {
    const { marks, creates } = plan([
      cat("food", "FOOD "),
      cat("groc", "Groceries", { parentId: "food" }),
    ]);
    expect(marks).toEqual(
      expect.arrayContaining([
        { id: "food", key: "food" },
        { id: "groc", key: "food.sub.groceries" },
      ]),
    );
    expect(creates.map((e) => e.key)).not.toContain("food");
    expect(creates.map((e) => e.key)).not.toContain("food.sub.groceries");
    expect(creates.map((e) => e.key)).toContain("food.sub.alcohol");
  });

  it("keeps a marked category that was renamed and adds no second one", () => {
    const { marks, creates } = plan([
      cat("food", "Tucker", { defaultKey: "food" }),
    ]);
    expect(marks).toEqual([]);
    expect(creates.map((e) => e.key)).not.toContain("food");
    expect(creates.map((e) => e.key)).toContain("food.sub.groceries");
  });

  it("finds a moved subcategory whose name the catalog uses once", () => {
    const { marks, creates } = plan([cat("groc", "Groceries")]);
    expect(marks).toContainEqual({ id: "groc", key: "food.sub.groceries" });
    expect(creates.map((e) => e.key)).not.toContain("food.sub.groceries");
  });

  it("does not move-match a name the catalog uses under several parents", () => {
    const { marks } = plan([cat("x", "Accessories")]);
    expect(marks).toEqual([]);
  });

  it("marks a country entry that exists and never adds one", () => {
    const { marks, creates } = plan([
      cat("tax", "Taxes"),
      cat("vat", "VAT", { parentId: "tax" }),
    ]);
    expect(marks).toContainEqual({ id: "vat", key: "taxes.sub.vat" });
    expect(creates.every((e) => e.generic)).toBe(true);
  });

  it("gives no two entries the same category", () => {
    const { marks } = plan([cat("a", "Fuel")]);
    expect(marks.length).toBeLessThanOrEqual(1);
  });

  it("changes nothing on a second run", () => {
    const first = plan([cat("a", "My own thing")]);
    const idOf = (key: string) => `id-${key}`;
    const after = [
      cat("a", "My own thing"),
      ...first.creates.map((e) =>
        cat(idOf(e.key), e.name, {
          parentId: e.parentKey ? idOf(e.parentKey) : null,
          categoryType: e.type,
          defaultKey: e.key,
        }),
      ),
    ];
    expect(plan(after)).toEqual({ marks: [], creates: [] });
  });
});

describe("planDefaultCategories, renamed or moved before marking", () => {
  const foodChildren = [
    "Alcohol",
    "Coffee Shops",
    "Dining Out",
    "Groceries",
    "Takeout",
  ];
  const under = (parentId: string) =>
    foodChildren.map((name) => cat(name, name, { parentId }));

  it.each([
    ["renamed", [cat("f", "Food & Drink"), ...under("f")]],
    [
      "moved",
      [cat("l", "Living"), cat("f", "Food", { parentId: "l" }), ...under("f")],
    ],
  ])("adds no twin of a %s parent or its children", (_label, existing) => {
    const { marks, creates } = plan(existing);
    expect(marks).toContainEqual({ id: "f", key: "food" });
    expect(creates.filter((e) => e.key.startsWith("food"))).toEqual([]);
  });

  it("does not take one shared subcategory as the same parent", () => {
    const { marks } = plan([
      cat("x", "Mine"),
      cat("o", "Other", { parentId: "x" }),
    ]);
    expect(marks.find((m) => m.id === "x")).toBeUndefined();
  });

  it("adds no children under a parent of another type", () => {
    const { marks, creates } = plan([
      cat("g", "Gifts", { categoryType: "income" }),
    ]);
    expect(marks).toContainEqual({ id: "g", key: "gifts" });
    expect(creates.filter((e) => e.parentKey === "gifts")).toEqual([]);
  });

  it("adds a new subcategory hidden under a hidden parent", () => {
    const { creates } = plan([
      cat("f", "Food", { defaultKey: "food", isHidden: true }),
    ]);
    const children = creates.filter((e) => e.parentKey === "food");
    expect(children.length).toBeGreaterThan(0);
    expect(children.every((e) => e.hidden)).toBe(true);
  });
});
