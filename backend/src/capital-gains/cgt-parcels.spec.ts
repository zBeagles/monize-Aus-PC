import { InvestmentAction } from "../securities/entities/investment-transaction.entity";
import { financialYearOf } from "../common/financial-year.util";
import {
  CgtRow,
  CgtSaleMethod,
  disposalTotal,
  foldCgtParcels,
  heldTwelveMonths,
  shareByWeight,
  type CgtReform,
} from "./cgt-parcels";

let nextId = 0;
const row = (
  action: InvestmentAction,
  date: string,
  part: Partial<CgtRow> = {},
): CgtRow => ({
  id: `t${++nextId}`,
  date,
  financialYear: financialYearOf(date, 7),
  accountId: "a1",
  taxpayer: "owner",
  securityId: "s1",
  action,
  quantity: 0,
  linkedTransactionId: null,
  cost: null,
  proceeds: null,
  adjustment: null,
  gap: null,
  ...part,
});
const buy = (date: string, quantity: number, cost: number | null) =>
  row(InvestmentAction.BUY, date, { quantity, cost });
const sell = (date: string, quantity: number, proceeds: number | null) =>
  row(InvestmentAction.SELL, date, { quantity, proceeds });

const fold = (rows: CgtRow[], method: CgtSaleMethod = "fifo") =>
  foldCgtParcels(rows, () => method);
const lines = (rows: CgtRow[], method: CgtSaleMethod = "fifo") =>
  fold(rows, method).flatMap((d) =>
    d.parcels.map((p) => [
      p.quantity,
      p.proceeds,
      p.cost,
      p.gain,
      p.discountable,
    ]),
  );

describe("foldCgtParcels", () => {
  const history = [buy("2024-01-10", 100, 1000), buy("2025-12-01", 100, 1500)];

  it("matches a sale to the oldest parcels (spec example 1)", () => {
    expect(lines([...history, sell("2026-02-01", 150, 3000)])).toEqual([
      [100, 2000, 1000, 1000, true],
      [50, 1000, 750, 250, false],
    ]);
  });

  it("takes the smallest taxable gain first (examples 2 and 3)", () => {
    expect(
      lines([...history, sell("2026-02-01", 150, 3000)], "lowestGain"),
    ).toEqual([
      [100, 2000, 1000, 1000, true],
      [50, 1000, 750, 250, false],
    ]);
    expect(
      lines([...history, sell("2026-02-01", 150, 2400)], "lowestGain"),
    ).toEqual([
      [100, 1600, 1500, 100, false],
      [50, 800, 500, 300, true],
    ]);
  });

  it("conserves cost and units to the cent over uneven sales", () => {
    const disposals = fold([
      buy("2024-01-10", 3, 100),
      sell("2024-02-01", 1, 40),
      sell("2024-02-02", 1, 40),
      sell("2024-02-03", 1, 40),
    ]);
    const costs = disposals.map((d) => disposalTotal(d, "cost") as number);
    expect(costs).toEqual([33.33, 33.34, 33.33]);
    expect(costs.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 8);
  });

  it("moves parcels with a transfer, keeping their dates and costs", () => {
    const out = row(InvestmentAction.TRANSFER_OUT, "2025-06-01", {
      quantity: 100,
    });
    const into = row(InvestmentAction.TRANSFER_IN, "2025-06-01", {
      quantity: 100,
      accountId: "a2",
      linkedTransactionId: out.id,
      cost: 1250,
    });
    const sale = { ...sell("2025-07-01", 100, 1500), accountId: "a2" };
    const disposals = fold([...history, out, into, sale]);
    expect(disposals).toHaveLength(1);
    expect(disposals[0].parcels[0]).toMatchObject({
      acquiredOn: "2024-01-10",
      cost: 1000,
      gain: 500,
      discountable: true,
    });
  });

  it("asks for the purchase date only where it decides the discount", () => {
    const into = row(InvestmentAction.TRANSFER_IN, "2025-01-10", {
      quantity: 100,
      cost: 1000,
    });
    const parcel = (date: string, proceeds: number) =>
      fold([into, sell(date, 100, proceeds)])[0].parcels[0];
    expect(parcel("2025-06-01", 1200)).toMatchObject({
      gain: null,
      gap: "unknownPurchaseDate",
    });
    expect(parcel("2025-06-01", 900)).toMatchObject({ gain: -100, gap: null });
    expect(parcel("2026-02-01", 1200)).toMatchObject({
      gain: 200,
      discountable: true,
      gap: null,
    });
  });

  it("scales units on a split and keeps cost and date", () => {
    expect(
      lines([
        buy("2024-01-10", 100, 1000),
        row(InvestmentAction.SPLIT, "2024-06-01", { quantity: 2 }),
        sell("2025-02-01", 100, 800),
      ]),
    ).toEqual([[100, 800, 500, 300, true]]);
  });

  it("lowers the cost held, and takes what it cannot absorb as a gain (example 7)", () => {
    const disposals = fold([
      buy("2024-01-10", 10, 20),
      row(InvestmentAction.COST_BASE_ADJUSTMENT, "2026-06-30", {
        adjustment: -30,
      }),
      sell("2026-07-10", 10, 50),
    ]);
    expect(disposals.map((d) => [d.kind, disposalTotal(d, "gain")])).toEqual([
      ["costBase", 10],
      ["sale", 50],
    ]);
    expect(disposals[0].parcels[0].discountable).toBe(true);
  });

  it("shares a return of capital and an increase by units", () => {
    expect(
      lines([
        ...history,
        row(InvestmentAction.RETURN_OF_CAPITAL, "2026-01-05", {
          adjustment: -100,
        }),
        row(InvestmentAction.COST_BASE_ADJUSTMENT, "2026-06-30", {
          adjustment: 20,
        }),
        sell("2026-07-01", 200, 3000),
      ]),
    ).toEqual([
      [100, 1500, 960, 540, true],
      [100, 1500, 1460, 40, false],
    ]);
  });

  it("applies a year-end adjustment to units already sold (example 8)", () => {
    const rows = [
      buy("2024-08-01", 100, 1000),
      sell("2026-03-01", 100, 1200),
      row(InvestmentAction.COST_BASE_ADJUSTMENT, "2026-06-30", {
        adjustment: -50,
      }),
    ];
    expect(lines(rows)).toEqual([[100, 1200, 950, 250, true]]);
    // Not a sale of an earlier year: there the statement has nothing to move.
    const earlier = [rows[0], sell("2025-03-01", 100, 1200), rows[2]];
    expect(fold(earlier)[1].parcels[0]).toMatchObject({
      gain: null,
      gap: "noUnits",
    });
  });

  it("shares a year-end adjustment between units sold that year and held (example 9)", () => {
    const disposals = fold([
      buy("2024-08-01", 100, 1000),
      sell("2026-03-01", 99, 1188),
      row(InvestmentAction.COST_BASE_ADJUSTMENT, "2026-06-30", {
        adjustment: -50,
      }),
      sell("2026-07-01", 1, 12),
    ]);
    expect(disposals.map((d) => [d.kind, disposalTotal(d, "gain")])).toEqual([
      ["sale", 247.5],
      ["sale", 2.5],
    ]);
  });

  it("counts units sold before a split as the later statement does", () => {
    const disposals = fold([
      buy("2024-08-01", 100, 1000),
      sell("2025-08-01", 50, 600),
      row(InvestmentAction.SPLIT, "2026-01-01", { quantity: 2 }),
      row(InvestmentAction.COST_BASE_ADJUSTMENT, "2026-06-30", {
        adjustment: -100,
      }),
      sell("2026-07-01", 100, 600),
    ]);
    expect(disposals.map((d) => disposalTotal(d, "cost"))).toEqual([450, 450]);
  });

  it("follows units to another broker for that year's statement only", () => {
    const history = (moved: string) => {
      const out = row(InvestmentAction.TRANSFER_OUT, moved, { quantity: 100 });
      return [
        buy("2024-08-01", 100, 1000),
        out,
        row(InvestmentAction.TRANSFER_IN, moved, {
          quantity: 100,
          accountId: "a2",
          linkedTransactionId: out.id,
        }),
        row(InvestmentAction.COST_BASE_ADJUSTMENT, "2026-06-30", {
          adjustment: -50,
        }),
        { ...sell("2026-08-01", 100, 1200), accountId: "a2" },
      ];
    };
    expect(lines(history("2026-03-01"))).toEqual([[100, 1200, 950, 250, true]]);
    expect(fold(history("2025-03-01")).map((d) => d.parcels[0].gap)).toEqual([
      "noUnits",
      null,
    ]);
  });

  it("treats a move to another taxpayer as a sale of unknown value (example 10)", () => {
    const out = row(InvestmentAction.TRANSFER_OUT, "2025-06-01", {
      quantity: 100,
    });
    const disposals = fold([
      buy("2024-01-10", 100, 1000),
      out,
      row(InvestmentAction.TRANSFER_IN, "2025-06-01", {
        quantity: 100,
        accountId: "a2",
        taxpayer: "super",
        linkedTransactionId: out.id,
        cost: 1000,
      }),
      { ...sell("2025-07-01", 100, 3000), accountId: "a2" },
    ]);
    expect(
      disposals.map((d) => [d.kind, d.accountId, d.parcels[0].gap]),
    ).toEqual([
      ["ownerChange", "a1", "changedOwner"],
      ["sale", "a2", "changedOwner"],
    ]);
    expect(disposals[1].parcels[0]).toMatchObject({
      acquiredOn: "2025-06-01",
      cost: null,
      gain: null,
    });
  });

  it("never drops a payment that cannot be converted or placed", () => {
    const unconverted = fold([
      buy("2024-08-01", 100, 1000),
      sell("2026-03-01", 100, 1200),
      row(InvestmentAction.RETURN_OF_CAPITAL, "2026-06-01"),
    ]);
    expect(unconverted.map((d) => d.parcels[0].gap)).toEqual([
      "unknownRate",
      "unknownRate",
    ]);
    const unknownCost = fold([
      row(InvestmentAction.ADD_SHARES, "2024-01-01", { quantity: 10 }),
      row(InvestmentAction.RETURN_OF_CAPITAL, "2026-06-01", {
        adjustment: -5000,
      }),
    ]);
    expect(unknownCost[0].parcels[0]).toMatchObject({
      gain: null,
      gap: "unknownCost",
    });
  });

  it("scales units sold short by a split", () => {
    const disposals = fold([
      sell("2024-01-01", 100, 500),
      row(InvestmentAction.SPLIT, "2024-02-01", { quantity: 2 }),
      buy("2024-03-01", 300, 1500),
      sell("2025-06-01", 200, 2000),
    ]);
    expect(disposals[1].parcels.map((p) => [p.quantity, p.gap])).toEqual([
      [100, null],
      [100, "unitsNotRecorded"],
    ]);
  });

  it("reports an unknown cost, an unconverted amount and unrecorded units", () => {
    const added = row(InvestmentAction.ADD_SHARES, "2024-01-01", {
      quantity: 10,
    });
    expect(
      fold([
        added,
        buy("2024-02-01", 10, 100),
        sell("2025-06-01", 25, 500),
      ])[0].parcels.map((p) => [p.quantity, p.gain, p.gap]),
    ).toEqual([
      [10, null, "unknownCost"],
      [10, 100, null],
      [5, null, "unitsNotRecorded"],
    ]);
    expect(
      fold([buy("2024-02-01", 10, 100), sell("2025-06-01", 10, null)])[0]
        .parcels[0],
    ).toMatchObject({ gain: null, gap: "unknownRate" });
    expect(
      fold([
        buy("2024-02-01", 10, 100),
        row(InvestmentAction.RETURN_OF_CAPITAL, "2024-03-01"),
        sell("2025-06-01", 10, 200),
      ])[0].parcels[0],
    ).toMatchObject({ cost: null, gap: "unknownRate" });
  });

  it("covers units sold before their purchase was recorded", () => {
    const disposals = fold([
      sell("2024-01-01", 5, 50),
      buy("2024-02-01", 10, 100),
      sell("2025-06-01", 10, 200),
    ]);
    expect(disposals[1].parcels.map((p) => [p.quantity, p.gap])).toEqual([
      [5, null],
      [5, "unitsNotRecorded"],
    ]);
  });

  it("removes units without a gain", () => {
    expect(
      lines([
        ...history,
        row(InvestmentAction.REMOVE_SHARES, "2026-01-01", { quantity: 100 }),
        sell("2026-02-01", 100, 2000),
      ]),
    ).toEqual([[100, 2000, 1500, 500, false]]);
  });
});

describe("heldTwelveMonths", () => {
  it("leaves out the days of purchase and sale", () => {
    expect(heldTwelveMonths("2025-03-10", "2026-03-10")).toBe(false);
    expect(heldTwelveMonths("2025-03-10", "2026-03-11")).toBe(true);
    expect(heldTwelveMonths("2024-02-29", "2025-02-28")).toBe(false);
    expect(heldTwelveMonths("2024-02-29", "2025-03-01")).toBe(true);
    // 1 March 2023 to 29 February 2024 is the twelve months between.
    expect(heldTwelveMonths("2023-02-28", "2024-02-29")).toBe(false);
    expect(heldTwelveMonths("2023-02-28", "2024-03-01")).toBe(true);
    expect(heldTwelveMonths("2024-02-28", "2025-03-01")).toBe(true);
  });
});

describe("shareByWeight", () => {
  it("adds up to the total", () => {
    expect(shareByWeight(100, [1, 1, 1])).toEqual([33.33, 33.33, 33.34]);
    expect(shareByWeight(-0.01, [1, 1])).toEqual([-0.01, 0]);
  });
});

describe("foldCgtParcels from 1 July 2027 (spec section 7)", () => {
  const row = (part: Partial<CgtRow>): CgtRow => ({
    id: "r",
    date: "2025-01-10",
    financialYear: 2025,
    accountId: "a1",
    taxpayer: "owner",
    securityId: "s1",
    action: InvestmentAction.BUY,
    quantity: 100,
    linkedTransactionId: null,
    cost: 1000,
    proceeds: null,
    adjustment: null,
    gap: null,
    ...part,
  });
  const sale = (proceeds: number, date = "2029-08-01") =>
    row({
      id: "x",
      date,
      financialYear: 2030,
      action: InvestmentAction.SELL,
      cost: null,
      proceeds,
    });
  // 30 June 2027 value: 15.00 a unit. CPI up 10% to September 2029.
  const reform: CgtReform = {
    unitValue: () => 15,
    cpiOf: (q: string) => ({ "2027-Q3": 100, "2029-Q3": 110 })[q] ?? null,
  };
  const fold = (rows: CgtRow[], with_ = reform) =>
    foldCgtParcels(rows, () => "fifo", with_)[0];

  it("splits a gain at the 30 June 2027 value and indexes the later part", () => {
    const sold = fold([row({}), sale(2000)]);
    expect(sold.parcels).toMatchObject([
      {
        period: "beforeReform",
        proceeds: 1500,
        cost: 1000,
        gain: 500,
        discountable: true,
      },
      {
        period: "afterReform",
        proceeds: 2000,
        cost: 1650,
        gain: 350,
        discountable: false,
      },
    ]);
    expect(disposalTotal(sold, "proceeds")).toBe(2000);
    expect(disposalTotal(sold, "gain")).toBe(850);
    expect(disposalTotal(sold, "cost")).toBe(1150);
  });

  it("never turns indexation into a loss", () => {
    const sold = fold([row({}), sale(1600)]);
    expect(sold.parcels[1]).toMatchObject({ gain: 0 });
  });

  it("keeps a loss since 30 June 2027 unindexed", () => {
    const sold = fold([row({}), sale(1200)]);
    expect(sold.parcels[1]).toMatchObject({ gain: -300, gap: null });
  });

  it("withholds a figure with no value or no CPI number", () => {
    const noValue = fold([row({}), sale(2000)], {
      ...reform,
      unitValue: () => null,
    });
    expect(noValue.parcels.map((p) => p.gap)).toEqual([
      "unknownValue",
      "unknownValue",
    ]);
    const noCpi = fold([row({}), sale(2000)], { ...reform, cpiOf: () => null });
    expect(noCpi.parcels[0].gain).toBe(500);
    expect(noCpi.parcels[1]).toMatchObject({ gain: null, gap: "unknownCpi" });
  });

  it("gives units bought after the change no discount and no earlier part", () => {
    const sold = fold([
      row({ date: "2027-08-01", financialYear: 2028 }),
      sale(2000),
    ]);
    expect(sold.parcels).toHaveLength(1);
    expect(sold.parcels[0]).toMatchObject({ gain: 900, discountable: false });
  });

  it("shares the earlier part of a parcel sold in two halves", () => {
    const half = { ...sale(1000), quantity: 50 };
    const sales = foldCgtParcels(
      [row({}), half, { ...half, id: "y" }],
      () => "fifo",
      reform,
    );
    expect(sales.map((s) => s.parcels[0].gain)).toEqual([250, 250]);
  });
});

describe("foldCgtParcels from 1 July 2027: dates and parcel choice", () => {
  const row = (part: Partial<CgtRow>): CgtRow => ({
    id: "r",
    date: "2027-08-01",
    financialYear: 2028,
    accountId: "a1",
    taxpayer: "owner",
    securityId: "s1",
    action: InvestmentAction.BUY,
    quantity: 100,
    linkedTransactionId: null,
    cost: 1000,
    proceeds: null,
    adjustment: null,
    gap: null,
    ...part,
  });
  const sale = (proceeds: number) =>
    row({
      id: "x",
      date: "2029-08-01",
      financialYear: 2030,
      action: InvestmentAction.SELL,
      cost: null,
      proceeds,
    });
  const reform: CgtReform = {
    unitValue: () => 15,
    cpiOf: (q) => ({ "2027-Q3": 100, "2029-Q3": 110 })[q] ?? null,
  };

  it("states no gain for units that arrive later with no purchase date", () => {
    const [sold] = foldCgtParcels(
      [row({ action: InvestmentAction.TRANSFER_IN }), sale(2000)],
      () => "fifo",
      reform,
    );
    expect(sold.parcels[0]).toMatchObject({
      gain: null,
      gap: "unknownPurchaseDate",
    });
  });

  it("ranks on the indexed gain", () => {
    const [sold] = foldCgtParcels(
      [
        row({ id: "old" }),
        row({ id: "new", date: "2029-07-01", cost: 1050 }),
        sale(1200),
      ],
      () => "lowestGain",
      reform,
    );
    expect(sold.parcels[0]).toMatchObject({
      acquiredOn: "2027-08-01",
      gain: 100,
    });
  });

  it("takes units of unknown earlier cost last", () => {
    const [sold] = foldCgtParcels(
      [
        row({
          id: "added",
          date: "2025-01-10",
          action: InvestmentAction.ADD_SHARES,
        }),
        row({ id: "bought" }),
        sale(2000),
      ],
      () => "lowestGain",
      reform,
    );
    expect(sold.parcels).toHaveLength(1);
    expect(sold.parcels[0].acquiredOn).toBe("2027-08-01");
  });
});
