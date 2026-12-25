import { cgtAmounts, netCapitalGain, statementGains } from "./cgt-year";

const gains = (otherGains: number, discountGains: number, losses = 0) => ({
  otherGains,
  discountGains,
  losses,
});

describe("netCapitalGain", () => {
  it("halves only the gains held for 12 months (spec example 1)", () => {
    expect(netCapitalGain(gains(250, 1000), 0)).toMatchObject({
      discount: 500,
      netCapitalGain: 750,
      lossesCarriedForward: 0,
    });
  });

  it("takes losses off before the discount, undiscounted gains first (example 4)", () => {
    expect(netCapitalGain(gains(250, 1000, 400), 100)).toMatchObject({
      lossesApplied: 500,
      discount: 375,
      netCapitalGain: 375,
      lossesCarriedForward: 0,
    });
  });

  it("carries a loss forward and never shows a negative gain (example 5)", () => {
    expect(netCapitalGain(gains(0, 0, 400), 0)).toMatchObject({
      netCapitalGain: 0,
      lossesCarriedForward: 400,
    });
    expect(netCapitalGain(gains(100, 100), 500)).toMatchObject({
      lossesApplied: 200,
      netCapitalGain: 0,
      lossesCarriedForward: 300,
    });
  });
});

describe("statementGains", () => {
  it("takes the fund's halving apart (example 6)", () => {
    const parts = statementGains(300, 160);
    expect(parts).toEqual({ otherGains: 20, discountGains: 280 });
    expect(netCapitalGain({ ...parts, losses: 60 }, 0).netCapitalGain).toBe(
      120,
    );
  });

  it("takes the net as stated when the two do not fit", () => {
    expect(statementGains(0, 50)).toEqual({ otherGains: 50, discountGains: 0 });
    expect(statementGains(100, 20)).toEqual({
      otherGains: 20,
      discountGains: 0,
    });
    expect(statementGains(100, 120)).toEqual({
      otherGains: 120,
      discountGains: 0,
    });
  });
});

describe("cgtAmounts", () => {
  it("sorts gains, and a loss on a long-held parcel is still a whole loss", () => {
    expect(
      cgtAmounts([
        { gain: 10, discountable: false },
        { gain: 20, discountable: true },
        { gain: -5, discountable: true },
        { gain: -7, discountable: false },
      ]),
    ).toEqual({ otherGains: 10, discountGains: 20, losses: 12 });
  });
});

describe("netCapitalGain from 1 July 2027", () => {
  const amounts = {
    otherGains: 800,
    discountGains: 1000,
    losses: 0,
    deferredOtherGains: 300,
  };

  it("takes losses off the deferred gains before the new-rules ones", () => {
    const result = netCapitalGain(amounts, 1500, 2028);
    // 300 then 1,000 deferred, then 200 of the 500 new.
    expect(result).toMatchObject({
      discount: 0,
      netCapitalGain: 300,
      newRulesGain: 300,
      lossesCarriedForward: 0,
    });
  });

  it("discounts only what is left of the deferred discount gains", () => {
    expect(netCapitalGain(amounts, 0, 2028)).toMatchObject({
      discount: 500,
      netCapitalGain: 1300,
      newRulesGain: 500,
    });
  });
});
