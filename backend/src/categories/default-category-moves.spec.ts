import { allDefaultEntries, ExistingCategory } from "./default-category-plan";
import { MOVED_DEFAULTS, planDefaultMoves } from "./default-category-moves";

const row = (
  id: string,
  name: string,
  parentId: string | null,
  defaultKey: string | null = null,
): ExistingCategory => ({
  id,
  name,
  parentId,
  categoryType: "expense",
  defaultKey,
  isHidden: false,
});

const parents = [
  row("ins", "Insurance", null, "insurance"),
  row("auto", "Automobile", null, "automobile"),
  row("hc", "Healthcare", null, "healthcare"),
];

describe("planDefaultMoves", () => {
  it("names only catalog entries as destinations, and none as sources", () => {
    const keys = new Set(allDefaultEntries().map((e) => e.key));
    for (const move of MOVED_DEFAULTS) {
      expect(keys).toContain(move.toKey);
      expect(keys).toContain(move.toParentKey);
      expect(keys).not.toContain(move.fromKey);
    }
  });

  it("moves the marked rows", () => {
    const plan = planDefaultMoves([
      ...parents,
      row("a", "Automobile", "ins", "insurance.sub.automobile"),
      row("h", "Health", "ins", "insurance.sub.health"),
    ]);
    expect(plan.moves.map((m) => [m.row.id, m.move.toKey])).toEqual([
      ["a", "automobile.sub.insurance"],
      ["h", "healthcare.sub.insurance"],
    ]);
    expect(plan.releases).toEqual([]);
  });

  it("moves an unmarked row found under Insurance", () => {
    const plan = planDefaultMoves([
      row("ins", "Insurance", null),
      row("d", "Disability", "ins"),
    ]);
    expect(plan.moves.map((m) => m.row.id)).toEqual(["d"]);
  });

  it("does nothing once a row has moved", () => {
    const plan = planDefaultMoves([
      ...parents,
      row("a", "Insurance", "auto", "automobile.sub.insurance"),
    ]);
    expect(plan).toEqual({ moves: [], releases: [] });
  });

  it("moves Streaming Services from Bills to Leisure", () => {
    for (const key of ["bills.sub.streamingServices", null]) {
      const plan = planDefaultMoves([
        row("bills", "Bills", null),
        row("leisure", "Leisure", null),
        row("s", "Streaming Services", "bills", key),
      ]);
      expect(plan.moves).toMatchObject([
        {
          row: { id: "s" },
          move: { toKey: "leisure.sub.tvStreamingService" },
          reparent: true,
        },
      ]);
    }
  });

  it("releases a row whose new place is already occupied", () => {
    const plan = planDefaultMoves([
      ...parents,
      row("mine", "Insurance", "auto"),
      row("a", "Automobile", "ins", "insurance.sub.automobile"),
    ]);
    expect(plan.moves).toEqual([]);
    expect(plan.releases).toEqual(["a"]);
  });

  it("sees an occupied place under a parent that is not yet marked", () => {
    const plan = planDefaultMoves([
      row("ins", "Insurance", null),
      row("auto", "Automobile", null),
      row("mine", "Insurance", "auto"),
      row("a", "Automobile", "ins"),
    ]);
    expect(plan).toEqual({ moves: [], releases: [] });
  });

  it("re-keys but leaves a row its owner filed elsewhere", () => {
    const plan = planDefaultMoves([
      ...parents,
      row("a", "Automobile", "hc", "insurance.sub.automobile"),
      row("h", "Health", "hc", "insurance.sub.health"),
    ]);
    expect(plan.releases).toEqual([]);
    expect(plan.moves.map((m) => m.reparent)).toEqual([false, false]);
  });

  it("renames a Health row already moved under Healthcare", () => {
    const plan = planDefaultMoves([
      ...parents,
      row("h", "Health", "hc", "healthcare.sub.health"),
    ]);
    expect(plan.moves).toMatchObject([
      { move: { toKey: "healthcare.sub.insurance" }, reparent: true },
    ]);
  });
});
