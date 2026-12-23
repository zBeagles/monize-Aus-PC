import { defaultFireInputs } from "./fire-defaults";
import { analyseFire } from "./fire-analysis";
import { projectFire } from "./fire-projection";
import { withdrawalRule } from "./fire-withdrawal-rule";

const inputs = (safeWithdrawalRate?: number) => ({
  ...defaultFireInputs(),
  annualExpenses: 60_000,
  safeWithdrawalRate,
});

describe("withdrawalRule", () => {
  it.each([
    [0.01, 6_000_000],
    [0.035, 1_714_285.7143],
    [0.04, 1_500_000],
    [0.1, 600_000],
  ])("needs spending divided by a rate of %d", (rate, amount) => {
    expect(withdrawalRule(inputs(rate))).toEqual({ rate, amount });
  });

  it("uses 4% for a scenario saved before the rate existed", () => {
    expect(withdrawalRule(inputs())).toEqual({ rate: 0.04, amount: 1_500_000 });
  });

  it("changes no other figure, on the plan or its analysis", () => {
    const options = { crashFall: 0.3, shareOfShares: 0.7, volatility: 0.12 };
    const at = (rate: number) => {
      const plan = projectFire(inputs(rate), 2026);
      const analysis = analyseFire(inputs(rate), 2026, 2040, options);
      const { withdrawalRule: summaryRule, ...summary } = plan.summary;
      const { withdrawalRule: targetRule, ...targets } = analysis.targets;
      expect(targetRule).toEqual(summaryRule);
      return { summary, years: plan.years, analysis: { ...analysis, targets } };
    };
    expect(at(0.1)).toEqual(at(0.01));
  });
});
