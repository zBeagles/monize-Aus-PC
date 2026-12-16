import { FireInputs, FirePersonInputs } from "./fire-types";

/**
 * Starting values for a new FIRE scenario (docs/specs/fire-projection.md).
 * They are a convenience, not a source of truth: every figure is shown to and
 * editable by the owner, and a saved scenario keeps what the owner chose.
 * The tax figures are the Australian resident rates for 2026-27 (the 16% rate
 * fell to 15% on 1 July 2026), the 2% Medicare levy, the 12% Superannuation
 * Guarantee and the 2026-27 concessional contributions cap.
 */
export function defaultFirePerson(name: string): FirePersonInputs {
  return {
    name,
    birthDate: "1985-01-01",
    preservationAgeOverride: 60,
    nonSuperBalance: 0,
    superBalance: 0,
    salary: 0,
    otherIncome: 0,
    employerSuperRate: 0.12,
    salarySacrificeRate: 0,
    nonConcessionalRate: 0,
  };
}

export function defaultFireInputs(): FireInputs {
  return {
    people: [defaultFirePerson("")],
    annualExpenses: 0,
    inflationRate: 0.03,
    growthRateAccumulation: 0.08,
    growthRateBridge: 0.06,
    growthRateRetirement: 0.05,
    superMustLastToAge: 90,
    mortgage: null,
    adjustments: [],
    taxBrackets: [
      { threshold: 0, rate: 0 },
      { threshold: 18200, rate: 0.15 },
      { threshold: 45000, rate: 0.3 },
      { threshold: 135000, rate: 0.37 },
      { threshold: 190000, rate: 0.45 },
    ],
    medicareLevyRate: 0.02,
    // 2026-27 single thresholds; off until the household has no hospital cover.
    medicareLevySurcharge: {
      applies: false,
      tiers: [
        { threshold: 0, rate: 0 },
        { threshold: 105000, rate: 0.01 },
        { threshold: 123000, rate: 0.0125 },
        { threshold: 164000, rate: 0.015 },
      ],
    },
    division293: { threshold: 250000, rate: 0.15 },
    concessionalCap: 32500,
    contributionsTaxRate: 0.15,
    superEarningsTaxRate: 0,
    frankingCreditRate: 0.3,
    withdrawalGainShare: 0.5,
    returnMix: {
      frankedDividends: 0.2,
      unfrankedIncome: 0.1,
      discountedGains: 0,
      undiscountedGains: 0,
      unrealisedGains: 0.7,
    },
    firstPersonInvestmentShare: 1,
  };
}
