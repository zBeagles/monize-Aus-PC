import {
  accrueDailyInterest,
  constantBalanceDailyInterest,
  daysBetween,
  datesInRange,
  previousInstalmentDate,
} from "./interest-accrual.util";

describe("interest-accrual.util (docs/specs/loan-daily-interest.md)", () => {
  it("counts the days of a period, the instalment day belonging to the next", () => {
    expect(daysBetween("2026-01-01", "2026-02-01")).toBe(31);
    expect(datesInRange("2026-01-30", "2026-02-02")).toEqual([
      "2026-01-30",
      "2026-01-31",
      "2026-02-01",
    ]);
    expect(datesInRange("2026-02-01", "2026-02-01")).toEqual([]);
  });

  it("steps back one cadence", () => {
    expect(previousInstalmentDate("MONTHLY", "2026-03-31")).toBe("2026-02-28");
    expect(previousInstalmentDate("WEEKLY", "2026-03-08")).toBe("2026-03-01");
    expect(previousInstalmentDate("BIWEEKLY", "2026-03-15")).toBe("2026-03-01");
    expect(previousInstalmentDate("QUARTERLY", "2026-04-01")).toBe(
      "2026-01-01",
    );
    expect(previousInstalmentDate("NOPE", "2026-04-01")).toBeNull();
  });

  it("sums each day's bearing balance at rate / 365 and rounds once", () => {
    // 10 days at 100,000 and 21 days at 90,000 (an extra 10,000 offset from day 11), 6%.
    const days = [
      ...Array.from({ length: 10 }, () => ({
        debt: 100000,
        offset: 0,
        annualRate: 6,
      })),
      ...Array.from({ length: 21 }, () => ({
        debt: 100000,
        offset: 10000,
        annualRate: 6,
      })),
    ];
    // (10 * 100000 + 21 * 90000) * 0.06 / 365 = 475.0685...
    expect(accrueDailyInterest(days)).toBe(475.0685);
  });

  it("never charges negative interest when the offset exceeds the debt", () => {
    expect(
      accrueDailyInterest([{ debt: 1000, offset: 5000, annualRate: 6 }]),
    ).toBe(0);
  });

  it("holds a balance constant for a projection", () => {
    expect(constantBalanceDailyInterest(150000, 6, 31)).toBe(764.3836);
    expect(constantBalanceDailyInterest(-5, 6, 31)).toBe(0);
  });
});
