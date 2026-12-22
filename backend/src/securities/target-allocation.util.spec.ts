import {
  buildTargetRows,
  splitCash,
  targetClassName,
  targetMixProblem,
} from "./target-allocation.util";

const holding = (assetClass: string, value: number) => ({ assetClass, value });
const target = (assetClass: string, targetPercent: number) => ({
  assetClass,
  targetPercent,
});
const byClass = (rows: ReturnType<typeof buildTargetRows>["rows"]) =>
  Object.fromEntries(rows.map((r) => [r.assetClass, r]));

describe("targetMixProblem", () => {
  it("accepts an empty mix and one adding to exactly 100", () => {
    expect(targetMixProblem([])).toBeNull();
    expect(
      targetMixProblem([
        target("equity", 33.33),
        target("fixedIncome", 33.33),
        target("cash", 33.34),
      ]),
    ).toBeNull();
  });

  it("refuses a mix over or under 100", () => {
    expect(targetMixProblem([target("equity", 99.99)])).toBe("total");
    expect(
      targetMixProblem([target("equity", 100), target("cash", 0.01)]),
    ).toBe("total");
  });

  it("refuses two spellings of one class", () => {
    expect(targetMixProblem([target("Stocks", 50), target("equity", 50)])).toBe(
      "duplicate",
    );
  });
});

describe("targetClassName", () => {
  it("reads aliases as the canonical class and keeps custom names", () => {
    expect(targetClassName("Bonds")).toBe("fixedIncome");
    expect(targetClassName("OTHER")).toBe("other");
    expect(targetClassName(" Real   Estate ")).toBe("Real Estate");
  });
});

describe("buildTargetRows", () => {
  it("buys and sells back to the target", () => {
    const { rows, knownSubtotal } = buildTargetRows(
      [holding("equity", 8000), holding("cash", 2000)],
      [target("equity", 60), target("fixedIncome", 30), target("cash", 10)],
      true,
      2,
    );
    expect(knownSubtotal).toBe(10000);
    const r = byClass(rows);
    expect(r.equity.tradeValue).toBe(-2000);
    expect(r.fixedIncome.tradeValue).toBe(3000);
    expect(r.cash.tradeValue).toBe(-1000);
  });

  it("sells a held class that has no target", () => {
    const r = byClass(
      buildTargetRows(
        [holding("crypto", 100), holding("equity", 900)],
        [target("equity", 100)],
        true,
        2,
      ).rows,
    );
    expect(r.crypto).toMatchObject({ targetPercent: 0, tradeValue: -100 });
    expect(r.equity.tradeValue).toBe(100);
  });

  it("keeps buys equal to sells when the shares do not divide evenly", () => {
    const { rows } = buildTargetRows(
      [holding("equity", 100.01)],
      [
        target("equity", 33.33),
        target("fixedIncome", 33.33),
        target("cash", 33.34),
      ],
      true,
      2,
    );
    const net = rows.reduce((s, r) => s + Math.round(r.tradeValue! * 100), 0);
    expect(net).toBe(0);
  });

  it("adds up and cancels on half-cent values", () => {
    const { rows, knownSubtotal } = buildTargetRows(
      [holding("equity", 10.005), holding("cash", 10.005)],
      [target("equity", 50), target("cash", 50)],
      true,
      2,
    );
    expect(knownSubtotal).toBe(20.02);
    expect(rows.map((r) => r.tradeValue)).toEqual([0, 0]);
  });

  it("merges spellings of a held class", () => {
    const { rows } = buildTargetRows(
      [holding("Real Estate", 10), holding("real estate", 5)],
      [],
      true,
      2,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].currentValue).toBe(15);
  });

  it("withholds every amount while the valuation is incomplete", () => {
    const [row] = buildTargetRows(
      [holding("equity", 100)],
      [target("equity", 100)],
      false,
      2,
    ).rows;
    expect(row.currentPercent).toBe(100);
    expect(row.targetValue).toBeNull();
    expect(row.tradeValue).toBeNull();
  });

  it("withholds amounts with no targets or nothing to divide", () => {
    expect(
      buildTargetRows([holding("equity", 1)], [], true, 2).rows[0],
    ).toMatchObject({ targetPercent: null, tradeValue: null });
    expect(
      buildTargetRows([], [target("equity", 100)], true, 2).rows[0],
    ).toMatchObject({ currentPercent: null, tradeValue: null });
  });
});

describe("splitCash", () => {
  it("spreads a balance over its classes and leaves the rest as cash", () => {
    expect(
      splitCash(
        1500,
        [
          {
            value: 1000,
            weightings: [
              { name: "equity", weight: 0.7 },
              { name: "fixedIncome", weight: 0.2 },
            ],
          },
        ],
        2,
      ),
    ).toEqual([
      holding("equity", 700),
      holding("fixedIncome", 200),
      holding("cash", 600),
    ]);
  });

  it("leaves no rounding behind on a fully described balance", () => {
    const weightings = [
      { name: "equity", weight: 0.5 },
      { name: "fixedIncome", weight: 0.5 },
    ];
    expect(splitCash(100.05, [{ value: 100.05, weightings }], 2)).toEqual([
      holding("equity", 50.03),
      holding("fixedIncome", 50.02),
      holding("cash", 0),
    ]);
  });

  it("leaves a negative balance as cash", () => {
    expect(
      splitCash(
        -50,
        [{ value: -50, weightings: [{ name: "equity", weight: 1 }] }],
        2,
      ),
    ).toEqual([holding("cash", -50)]);
  });
});
