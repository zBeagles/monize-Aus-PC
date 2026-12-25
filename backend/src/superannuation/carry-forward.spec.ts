import { carryForward, CarryYearInput } from "./carry-forward";
import { concessionalCapFor, division293Tax } from "./super-law";

const year = (
  financialYear: number,
  concessional: number | null,
  part: Partial<CarryYearInput> = {},
): CarryYearInput => ({
  financialYear,
  cap: concessionalCapFor(financialYear, 2027, 32_500),
  concessional,
  stated: null,
  balance: 400_000,
  ...part,
});

// The spec's example: FY2019 to FY2021 fully used.
const history = [
  year(2019, 25_000),
  year(2020, 25_000),
  year(2021, 25_000),
  year(2022, 20_000),
  year(2023, 27_500),
  year(2024, 10_000),
  year(2025, 30_000),
  year(2026, 40_000),
];
const unused = (result: ReturnType<typeof carryForward>) =>
  result.years.map((y) => y.unused);

describe("carryForward", () => {
  it("draws a year's excess from the oldest amount first", () => {
    const result = carryForward(2027, history, 32_500, 400_000);
    expect(unused(result)).toEqual([0, 0, 15_000, 0, 0]);
    expect(result.carried).toBe(15_000);
    expect(result.availableCap).toBe(47_500);
  });

  it("gives the year's cap alone with a balance of 500,000 or more", () => {
    expect(carryForward(2027, history, 32_500, 500_000).availableCap).toBe(
      32_500,
    );
  });

  it("cannot say without the balance", () => {
    const result = carryForward(2027, history, 32_500, null);
    expect(result).toMatchObject({ eligible: null, availableCap: null });
    expect(result.carried).toBe(15_000);
  });

  it("expires an amount after five years", () => {
    const result = carryForward(
      2027,
      [year(2019, 0), year(2020, 0), year(2021, 0), ...history.slice(3)],
      32_500,
      400_000,
    );
    expect(result.years.map((y) => y.financialYear)).toEqual([
      2022, 2023, 2024, 2025, 2026,
    ]);
  });

  it("treats a year the records cannot say as unknown, not unused", () => {
    const rows = history.map((y) =>
      y.financialYear === 2023 ? { ...y, concessional: null } : y,
    );
    const result = carryForward(2027, rows, 32_500, 400_000);
    expect(result.carried).toBeNull();
    expect(result.availableCap).toBeNull();
    expect(result.knownCarried).toBeGreaterThanOrEqual(0);
  });

  it("lets typed contributions replace the records, then draws as usual", () => {
    const rows = history.map((y) =>
      y.financialYear === 2022 ? { ...y, stated: 24_500 } : y,
    );
    const result = carryForward(2027, rows, 32_500, 400_000);
    // 3,000 unused in FY2022, all drawn by FY2026, then 7,000 from FY2024.
    expect(unused(result)).toEqual([0, 0, 10_500, 0, 0]);
  });

  it("leaves what was drawn unknown when a past balance is not given", () => {
    const rows = history.map((y) =>
      y.financialYear === 2026 ? { ...y, balance: null } : y,
    );
    expect(unused(carryForward(2027, rows, 32_500, 400_000))).toEqual([
      null,
      0,
      null,
      0,
      0,
    ]);
  });

  it("names the year whose balance is needed", () => {
    const rows = history.map((y) =>
      y.financialYear === 2026 ? { ...y, balance: null } : y,
    );
    expect(carryForward(2027, rows, 32_500, 400_000).balanceNeeded).toEqual([
      2026,
    ]);
  });

  it("draws nothing from a year that failed the balance test", () => {
    const rows = history.map((y) =>
      y.financialYear === 2026 ? { ...y, balance: 600_000 } : y,
    );
    expect(carryForward(2027, rows, 32_500, 400_000).carried).toBe(25_000);
  });

  it("carries nothing into a year before FY2020", () => {
    expect(carryForward(2019, [], 25_000, null).availableCap).toBe(25_000);
  });
});

describe("division293Tax", () => {
  it.each([
    [240_000, 15_000, 750],
    [260_000, 30_000, 4_500],
    [200_000, 25_000, 0],
  ])("income %i with %i contributions is %i", (income, c, tax) => {
    expect(division293Tax(2027, income, c)).toBe(tax);
  });

  it("is not worked out before FY2018", () => {
    expect(division293Tax(2017, 400_000, 25_000)).toBeNull();
  });
});

describe("concessionalCapFor", () => {
  it("keeps the law's figure for a past year and the setting for this one", () => {
    expect(concessionalCapFor(2024, 2027, 99_000)).toBe(27_500);
    expect(concessionalCapFor(2027, 2027, 99_000)).toBe(99_000);
  });
});
