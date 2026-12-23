import {
  FireAgePensionInputs,
  FireCapitalGainsInputs,
  FireInputs,
  FireMinimumWithdrawal,
  FirePersonInputs,
} from "./fire-types";

/** Tax on super earnings before pension phase (ATO, 15%). */
export const DEFAULT_SUPER_ACCUMULATION_TAX_RATE = 0.15;

/** The "4% rule": a starting point for the owner's own safe withdrawal rate. */
export const DEFAULT_SAFE_WITHDRAWAL_RATE = 0.04;

/** The general transfer balance cap for 2026-27. */
export const DEFAULT_TRANSFER_BALANCE_CAP = 2_100_000;

/**
 * Minimum yearly withdrawals from super in pension phase, by age (ATO,
 * "Payments from super", 2023-24 onwards).
 */
export function defaultMinimumWithdrawals(): FireMinimumWithdrawal[] {
  return [
    { fromAge: 0, rate: 0.04 },
    { fromAge: 65, rate: 0.05 },
    { fromAge: 75, rate: 0.06 },
    { fromAge: 80, rate: 0.07 },
    { fromAge: 85, rate: 0.09 },
    { fromAge: 90, rate: 0.11 },
    { fromAge: 95, rate: 0.14 },
  ];
}

/** The capital gains rules that apply from 1 July 2027. */
export function defaultCapitalGains(): FireCapitalGainsInputs {
  return { indexationFrom2027: true, minimumTaxRate: 0.3 };
}

/**
 * Age Pension rates and thresholds from 20 September 2026 (assets and income
 * free areas from 1 July 2026), fortnightly figures times 26. The assets
 * taper is $3 a fortnight per $1,000: 7.8 cents a year per dollar.
 */
export function defaultAgePension(): FireAgePensionInputs {
  return {
    applies: true,
    homeowner: true,
    otherAssets: 0,
    qualifyingAge: 67,
    single: {
      maximumRate: 32180.2,
      assetsFreeHomeowner: 333000,
      assetsFreeNonHomeowner: 600000,
      incomeFree: 5876,
      deemingThreshold: 66800,
    },
    couple: {
      maximumRate: 48516,
      assetsFreeHomeowner: 499000,
      assetsFreeNonHomeowner: 766000,
      incomeFree: 10296,
      deemingThreshold: 110600,
    },
    assetsTaper: 0.078,
    incomeTaper: 0.5,
    deemingLowerRate: 0.0175,
    deemingUpperRate: 0.0375,
    workBonus: 7800,
  };
}

/** Inputs with every setting an older scenario lacks filled in. */
export type ResolvedFireInputs = FireInputs &
  Required<
    Pick<
      FireInputs,
      | "superAccumulationTaxRate"
      | "transferBalanceCap"
      | "superMinimumWithdrawals"
      | "capitalGains"
      | "agePension"
    >
  >;

/**
 * Fills the tax and pension rules a scenario saved before they existed does
 * not hold. They are the law, not a choice the owner made, so an older
 * scenario gets them rather than being projected as if they did not exist.
 */
export function withRuleDefaults(inputs: FireInputs): ResolvedFireInputs {
  return {
    ...inputs,
    superAccumulationTaxRate:
      inputs.superAccumulationTaxRate ?? DEFAULT_SUPER_ACCUMULATION_TAX_RATE,
    transferBalanceCap:
      inputs.transferBalanceCap ?? DEFAULT_TRANSFER_BALANCE_CAP,
    superMinimumWithdrawals:
      inputs.superMinimumWithdrawals ?? defaultMinimumWithdrawals(),
    capitalGains: inputs.capitalGains ?? defaultCapitalGains(),
    agePension: inputs.agePension ?? defaultAgePension(),
  };
}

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
    safeWithdrawalRate: DEFAULT_SAFE_WITHDRAWAL_RATE,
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
    superAccumulationTaxRate: DEFAULT_SUPER_ACCUMULATION_TAX_RATE,
    transferBalanceCap: DEFAULT_TRANSFER_BALANCE_CAP,
    superMinimumWithdrawals: defaultMinimumWithdrawals(),
    capitalGains: defaultCapitalGains(),
    agePension: defaultAgePension(),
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
