import { agePensionFor, deemedIncome } from "./fire-age-pension";
import { defaultAgePension } from "./fire-defaults";

const rules = defaultAgePension();
const base = {
  ages: [70],
  nonSuper: 0,
  assessedSuper: 0,
  salaries: [0],
  otherIncomes: [0],
};

describe("agePensionFor", () => {
  it("pays the full rate under both free areas, and nothing before the qualifying age", () => {
    expect(agePensionFor(rules, base)).toEqual([32180.2]);
    expect(agePensionFor(rules, { ...base, ages: [66] })).toEqual([0]);
    expect(agePensionFor(rules, { ...base, ages: [67] })).toEqual([32180.2]);
  });

  it("pays nothing when switched off or absent", () => {
    expect(agePensionFor({ ...rules, applies: false }, base)).toEqual([0]);
    expect(agePensionFor(undefined, base)).toEqual([0]);
  });

  it("deems financial assets at two rates", () => {
    // 66,800 x 1.75% + 33,200 x 3.75% = 1,169 + 1,245.
    expect(deemedIncome(100000, 66800, 0.0175, 0.0375)).toBeCloseTo(2414, 6);
    expect(deemedIncome(50000, 66800, 0.0175, 0.0375)).toBeCloseTo(875, 6);
  });

  it("cuts a single homeowner's pension by the assets test", () => {
    // 200,000 over 333,000 x 7.8% = 15,600 off. The income test is gentler:
    // deemed 1,169 + 466,200 x 3.75% = 18,651.50, 12,775.50 over, 6,387.75 off.
    const [paid] = agePensionFor(rules, {
      ...base,
      nonSuper: 333000,
      assessedSuper: 200000,
    });
    expect(paid).toBeCloseTo(32180.2 - 15600, 4);
  });

  it("reaches zero at the published single homeowner cut-off", () => {
    const at = (nonSuper: number) =>
      agePensionFor(rules, { ...base, nonSuper })[0];
    expect(at(745000)).toBeGreaterThan(0);
    expect(at(746000)).toBe(0);
  });

  it("reaches zero at the published couple homeowner cut-off", () => {
    const at = (nonSuper: number) =>
      agePensionFor(rules, {
        ages: [70, 70],
        nonSuper,
        assessedSuper: 0,
        salaries: [0, 0],
        otherIncomes: [0, 0],
      })[0];
    expect(at(1120000)).toBeGreaterThan(0);
    expect(at(1121500)).toBe(0);
  });

  it("gives a renter the higher assets free area", () => {
    const year = { ...base, nonSuper: 600000 };
    // Income test at 600,000: deemed 1,169 + 533,200 x 3.75% = 21,164;
    // 15,288 over, 7,644 off.
    expect(agePensionFor({ ...rules, homeowner: false }, year)[0]).toBeCloseTo(
      32180.2 - 7644,
      4,
    );
    expect(agePensionFor(rules, year)[0]).toBeCloseTo(
      32180.2 - 267000 * 0.078,
      4,
    );
  });

  it("counts assets outside the planner in the assets test but does not deem them", () => {
    const [paid] = agePensionFor({ ...rules, otherAssets: 343000 }, base);
    expect(paid).toBeCloseTo(32180.2 - 10000 * 0.078, 4);
  });

  it("cuts by the income test, sparing the work bonus", () => {
    // 20,000 of other income: 14,124 over the free area, half lost.
    expect(
      agePensionFor(rules, { ...base, otherIncomes: [20000] })[0],
    ).toBeCloseTo(32180.2 - 7062, 4);
    // 20,000 of salary loses the 7,800 bonus first.
    expect(agePensionFor(rules, { ...base, salaries: [20000] })[0]).toBeCloseTo(
      32180.2 - 3162,
      4,
    );
  });

  it("pays half the couple rate to the one partner old enough", () => {
    expect(
      agePensionFor(rules, {
        ages: [68, 60],
        nonSuper: 100000,
        assessedSuper: 0,
        salaries: [0, 0],
        otherIncomes: [0, 0],
      }),
    ).toEqual([24258, 0]);
  });
});
