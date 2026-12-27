import {
  replaySuperOptions,
  SuperOptionLedgerInput,
  SuperOptionLedgerRow,
} from "./super-option-ledger";

const BAL = "balanced";
const AGG = "aggressive";

const row = (
  date: string,
  amount: number,
  kind: SuperOptionLedgerRow["kind"] = "capital",
  optionId: string | null = null,
): SuperOptionLedgerRow => ({ date, amount, kind, optionId });

const base = (
  over: Partial<SuperOptionLedgerInput> = {},
): SuperOptionLedgerInput => ({
  decimals: 4,
  openingBalance: 100_000,
  options: [
    { id: BAL, position: 1 },
    { id: AGG, position: 2 },
  ],
  splits: [],
  rows: [],
  switches: [],
  ...over,
});

const figures = (input: SuperOptionLedgerInput) => {
  const result = replaySuperOptions(input);
  return {
    ...result,
    byId: Object.fromEntries(result.options.map((o) => [o.optionId, o])),
  };
};

describe("replaySuperOptions", () => {
  // docs/specs/super-fund-options.md section 6.
  const example = base({
    splits: [{ effectiveDate: "2026-10-01", optionId: AGG, weight: 10_000 }],
    rows: [
      row("2026-09-30", 1_000, "earnings", BAL),
      row("2026-11-01", 1_000),
      row("2026-12-31", 500, "earnings", BAL),
      row("2026-12-31", 1_500, "earnings", AGG),
    ],
    switches: [
      {
        id: "s1",
        date: "2026-10-01",
        sequence: 1,
        fromOptionId: BAL,
        toOptionId: AGG,
        amount: 50_500,
      },
    ],
  });

  it("answers the worked example", () => {
    const result = figures(example);
    expect(result.byId[BAL]).toMatchObject({ balance: 51_000, cost: 50_000 });
    expect(result.byId[AGG]).toMatchObject({ balance: 53_000, cost: 51_500 });
    expect(result.beforeSwitching).toBe(500);
    expect(result.inconsistent).toBeNull();
  });

  it("gives the first option the whole history before any split", () => {
    const result = figures(base({ rows: [row("2026-01-01", 10)] }));
    expect(result.byId[BAL].balance).toBe(100_010);
    expect(result.byId[AGG].balance).toBe(0);
  });

  it("shares money in by the split, exactly, with no share of the other sign", () => {
    const options = [1, 2, 3].map((n) => ({ id: `o${n}`, position: n }));
    const result = figures(
      base({
        openingBalance: 0,
        options,
        splits: options.map((o, i) => ({
          effectiveDate: "2026-01-01",
          optionId: o.id,
          weight: i === 0 ? 3_334 : 3_333,
        })),
        rows: [row("2026-01-02", 0.0001), row("2026-01-02", 100)],
      }),
    );
    const balances = result.options.map((o) => o.balance);
    expect(balances.reduce((a, b) => a + b, 0)).toBeCloseTo(100.0001, 4);
    expect(balances.every((b) => b >= 0)).toBe(true);
  });

  it("takes fees, tax and withdrawals in proportion to what each option holds", () => {
    const result = figures(
      base({
        openingBalance: 0,
        splits: [
          { effectiveDate: "2026-01-01", optionId: BAL, weight: 7_500 },
          { effectiveDate: "2026-01-01", optionId: AGG, weight: 2_500 },
        ],
        rows: [
          row("2026-01-02", 1_000),
          row("2026-02-01", -100, "fee"),
          row("2026-03-01", -500),
        ],
      }),
    );
    expect(result.byId[BAL].balance).toBe(300);
    expect(result.byId[AGG].balance).toBe(100);
    // Fees are a result, not capital taken out.
    expect(result.byId[BAL].cost).toBe(750 - 375);
    expect(result.inconsistent).toBeNull();
  });

  it("ignores a row given to another fund's option", () => {
    const result = figures(
      base({ rows: [row("2026-01-01", 5, "earnings", "elsewhere")] }),
    );
    expect(result.byId[BAL].balance).toBe(100_005);
  });

  it("names a switch that no longer fits, after a ledger edit", () => {
    const result = figures({
      ...example,
      openingBalance: 1_000,
    });
    expect(result.inconsistent).toEqual({ date: "2026-10-01", switchId: "s1" });
  });

  it("flags an option a pick has taken below zero", () => {
    const result = figures(
      base({ rows: [row("2026-01-01", -10, "capital", AGG)] }),
    );
    expect(result.inconsistent).toEqual({
      date: "2026-01-01",
      switchId: null,
    });
  });

  it("carries a loss with the switched money", () => {
    const result = figures(
      base({
        rows: [row("2026-01-01", -20_000, "earnings", BAL)],
        switches: [
          {
            id: "s1",
            date: "2026-02-01",
            sequence: 1,
            fromOptionId: BAL,
            toOptionId: AGG,
            amount: 80_000,
          },
        ],
      }),
    );
    expect(result.byId[BAL]).toMatchObject({ balance: 0, cost: 0 });
    expect(result.byId[AGG]).toMatchObject({ balance: 80_000, cost: 80_000 });
    expect(result.beforeSwitching).toBe(-20_000);
  });

  it("runs a day's rows before its switches, and switches in sequence", () => {
    const sw = (id: string, sequence: number, from: string, to: string) => ({
      id,
      date: "2026-01-01",
      sequence,
      fromOptionId: from,
      toOptionId: to,
      amount: 100_100,
    });
    const result = figures(
      base({
        rows: [row("2026-01-01", 100)],
        switches: [sw("back", 2, AGG, BAL), sw("out", 1, BAL, AGG)],
      }),
    );
    expect(result.inconsistent).toBeNull();
    expect(result.byId[BAL].balance).toBe(100_100);
  });

  it("answers nothing for a fund with no option", () => {
    expect(figures(base({ options: [] })).options).toEqual([]);
  });
});
