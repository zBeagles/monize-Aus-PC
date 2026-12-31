import { classifyCadence } from "./cadence.util";

describe("classifyCadence", () => {
  it.each([
    ["WEEKLY", ["2026-01-02", "2026-01-09", "2026-01-16"]],
    ["BIWEEKLY", ["2026-01-02", "2026-01-16", "2026-01-30", "2026-02-13"]],
    ["SEMIMONTHLY", ["2026-01-01", "2026-01-15", "2026-02-01", "2026-02-15"]],
    ["EVERY4WEEKS", ["2026-01-02", "2026-01-30", "2026-02-27", "2026-03-27"]],
    ["MONTHLY", ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]],
    ["EVERY2MONTHS", ["2026-01-05", "2026-03-05", "2026-05-05"]],
    ["QUARTERLY", ["2026-01-05", "2026-04-05", "2026-07-05"]],
    ["SEMIANNUAL", ["2025-01-05", "2025-07-05", "2026-01-05"]],
    ["YEARLY", ["2025-03-01", "2026-03-01"]],
  ])("reads a %s series", (expected, dates) => {
    expect(classifyCadence(dates)).toBe(expected);
  });

  it("tolerates one missed month", () => {
    expect(
      classifyCadence([
        "2026-01-05",
        "2026-02-05",
        "2026-03-05",
        "2026-05-05",
        "2026-06-05",
      ]),
    ).toBe("MONTHLY");
  });

  it("keeps a monthly series with one late payment", () => {
    expect(
      classifyCadence([
        "2026-07-05",
        "2026-08-05",
        "2026-09-15",
        "2026-10-05",
        "2026-11-05",
        "2026-12-05",
      ]),
    ).toBe("MONTHLY");
  });

  it("finds no cadence in irregular dates or a single one", () => {
    expect(
      classifyCadence(["2026-01-01", "2026-01-04", "2026-03-20", "2026-04-01"]),
    ).toBeNull();
    expect(classifyCadence(["2026-01-01"])).toBeNull();
  });
});
