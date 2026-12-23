import { smallestSumThatLasts } from "./fire-required";

const none = () => 0;

describe("smallestSumThatLasts", () => {
  it("is the present value of the needs when no pension is paid", () => {
    const years = [
      { need: 1100, pensionOn: none },
      { need: 1210, pensionOn: none },
    ];
    expect(smallestSumThatLasts(years, 0.1)).toBeCloseTo(2000, 6);
    expect(smallestSumThatLasts([], 0.1)).toBe(0);
  });

  it("does not let a later surplus pay for an earlier year", () => {
    const years = [
      { need: 1000, pensionOn: none },
      { need: -5000, pensionOn: none },
    ];
    expect(smallestSumThatLasts(years, 0)).toBe(1000);
  });

  it("needs nothing when the pension alone is enough", () => {
    expect(
      smallestSumThatLasts([{ need: 900, pensionOn: () => 1000 }], 0),
    ).toBe(0);
  });

  it("lasts to the dollar: a dollar less runs out", () => {
    const taper = (held: number) =>
      Math.max(0, 30000 - Math.max(0, held - 300000) * 0.078);
    const years = Array.from({ length: 25 }, () => ({
      need: 60000,
      pensionOn: taper,
    }));
    const closing = (opening: number) =>
      years.reduce(
        (held, y) =>
          held < 0 ? held : held * 1.02 - y.need + y.pensionOn(held),
        opening,
      );
    const sum = smallestSumThatLasts(years, 0.02);
    expect(closing(sum + 0.01)).toBeGreaterThanOrEqual(0);
    expect(closing(sum - 1)).toBeLessThan(0);
  });
});
