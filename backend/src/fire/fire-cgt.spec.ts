import {
  afterBuying,
  afterSelling,
  minimumGainsTax,
  openingGainState,
  realisedByWithdrawal,
  shareBeforeReform,
  startGainYear,
} from "./fire-cgt";

const rules = { indexationFrom2027: true, minimumTaxRate: 0.3 };

describe("capital gains outside super", () => {
  it("splits 2027 at 1 July", () => {
    expect([2026, 2027, 2028].map(shareBeforeReform)).toEqual([1, 0.5, 0]);
  });

  it("halves a gain realised before the changeover", () => {
    // 100,000 half gain: selling 10,000 realises 5,000, half of it taxable.
    const state = openingGainState(100000, 0.5);
    expect(realisedByWithdrawal(state, 2026, 100000, 10000)).toEqual({
      taxable: 2500,
      indexed: 0,
    });
  });

  it("sets the gain to 1 July 2027 aside and indexes from there", () => {
    const opened = openingGainState(100000, 0.4);
    const at2027 = startGainYear(opened, 2027, true, 100000, 0, 0);
    expect(at2027).toEqual({ costBase: 100000, earlierGain: 40000 });
    // Grown to 150,000 by 2030 in today's dollars; sell a tenth: 4,000 of
    // earlier gain (half taxable) and 5,000 of real gain since (all taxable).
    const sold = realisedByWithdrawal(at2027, 2030, 150000, 15000);
    expect(sold.indexed).toBeCloseTo(5000, 6);
    expect(sold.taxable).toBeCloseTo(7000, 6);
  });

  it("lets inflation shrink the earlier gain but not the indexed base", () => {
    const at2027 = { costBase: 100000, earlierGain: 40000 };
    const next = startGainYear(at2027, 2028, false, 100000, 0, 0.25);
    expect(next.costBase).toBe(100000);
    expect(next.earlierGain).toBeCloseTo(32000, 6);
  });

  it("lets inflation shrink the unindexed cost before the changeover", () => {
    const next = startGainYear(
      openingGainState(100000, 0),
      2026,
      false,
      100000,
      0,
      0.25,
    );
    expect(next.costBase).toBeCloseTo(80000, 6);
  });

  it("never lets indexation make a loss", () => {
    const at2027 = { costBase: 100000, earlierGain: 0 };
    expect(realisedByWithdrawal(at2027, 2030, 80000, 8000)).toEqual({
      taxable: 0,
      indexed: 0,
    });
  });

  it("carries the cost base through sales and purchases", () => {
    const state = { costBase: 100000, earlierGain: 40000 };
    expect(afterSelling(state, 0.25)).toEqual({
      costBase: 75000,
      earlierGain: 30000,
    });
    expect(afterBuying(state, 5000).costBase).toBe(105000);
  });

  it("tops the tax on an indexed gain up to the minimum, unless a pension is paid", () => {
    expect(minimumGainsTax(10000, 1400, false, rules)).toBeCloseTo(1600, 6);
    expect(minimumGainsTax(10000, 3700, false, rules)).toBe(0);
    expect(minimumGainsTax(10000, 1400, true, rules)).toBe(0);
  });
});
