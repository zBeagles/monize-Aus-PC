import { superInvestmentYear } from "./super-earnings";

/** The balance-tracked year (docs/specs/superannuation.md 5d). */
describe("superInvestmentYear", () => {
  const start = "2026-07-01";
  const row = (date: string, amount: number, isEarnings = false) => ({
    date,
    amount,
    isEarnings,
    isFee: false,
  });

  it("works the spec's example", () => {
    const result = superInvestmentYear(start, 100000, [
      row("2027-01-01", 10000),
      row("2027-06-30", 8500, true),
    ]);
    expect(result).toEqual({
      opening: 100000,
      earnings: 8500,
      closing: 118500,
      lastStatementDate: "2027-06-30",
      returnPercent: 8.1,
    });
  });

  it("takes fees off the return, but not off the earnings", () => {
    const result = superInvestmentYear(start, 100000, [
      row("2027-01-01", 10000),
      { ...row("2027-03-31", -500), isFee: true },
      row("2027-06-30", 8500, true),
    ]);
    expect(result.earnings).toBe(8500);
    expect(result.closing).toBe(118000);
    // 8,000 / 104,931.51, the spec's base
    expect(result.returnPercent).toBe(7.62);
  });

  it("answers no earnings before the first statement", () => {
    const result = superInvestmentYear(start, 100, [row("2026-08-01", 50)]);
    expect(result).toEqual({
      opening: 100,
      earnings: null,
      closing: 150,
      lastStatementDate: null,
      returnPercent: null,
    });
  });

  it("nets a loss and ignores money that arrived after the last statement", () => {
    const result = superInvestmentYear(start, 1000, [
      row("2026-09-30", -50, true),
      row("2026-12-01", 100000),
    ]);
    expect(result.earnings).toBe(-50);
    expect(result.returnPercent).toBe(-5);
    expect(result.closing).toBe(100950);
  });

  it("gives no percentage without a base", () => {
    expect(
      superInvestmentYear(start, 0, [row("2026-07-01", 5, true)]).returnPercent,
    ).toBeNull();
  });
});
