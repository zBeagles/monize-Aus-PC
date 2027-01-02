import { daysBetweenYMD } from "./date-days.util";

describe("daysBetweenYMD", () => {
  it("counts whole calendar days across a month and a DST change", () => {
    expect(daysBetweenYMD("2027-03-27", "2027-03-29")).toBe(2);
    expect(daysBetweenYMD("2027-01-31", "2027-02-01")).toBe(1);
    expect(daysBetweenYMD("2027-02-01", "2027-01-31")).toBe(-1);
  });
});
