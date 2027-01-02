/**
 * The FIRE projection's shapes, mirroring backend/src/fire/fire-types.ts
 * (docs/specs/fire-projection.md). Figures are in today's dollars; rates are
 * fractions (0.08 = 8%).
 */

export const FIRE_ADJUSTMENT_KINDS = ['EXPENSE', 'SALARY', 'OTHER_INCOME'] as const;
export type FireAdjustmentKind = (typeof FIRE_ADJUSTMENT_KINDS)[number];

/** The server's limits (backend/src/fire/dto/fire-inputs.dto.ts). */
export const MAX_FIRE_PEOPLE = 2;
export const MAX_FIRE_ADJUSTMENTS = 100;
export const MAX_FIRE_TAX_BRACKETS = 12;
export const MAX_FIRE_LINKED_ACCOUNTS = 50;
export const MAX_FIRE_ONE_OFFS = 20;
export const MAX_FIRE_PART_TIME_YEARS = 40;

export interface FirePersonInputs {
  name: string;
  birthDate: string;
  preservationAgeOverride: number | null;
  /** Outside-super investments held outside Monize, added to the picked accounts. */
  nonSuperBalance: number;
  /** Super held outside Monize, added to the picked accounts. */
  superBalance: number;
  /** Absent in scenarios saved before accounts could be picked. */
  nonSuperAccountIds?: string[];
  superAccountIds?: string[];
  salary: number;
  otherIncome: number;
  employerSuperRate: number;
  salarySacrificeRate: number;
  nonConcessionalRate: number;
  /** Gross part-time pay a year for the household's `partTimeYears` after FIRE. */
  partTimeSalary?: number;
}

/** Untaxed money received once: an inheritance, what downsizing frees up. */
export interface FireOneOffAmount {
  label: string;
  year: number;
  amount: number;
}

/** A home loan read from a Monize account, as it stands today. */
export interface FireHomeLoan {
  id: string;
  name: string;
  balance: number;
  interestRate: number;
  offsetBalance: number;
  repayment: number;
  periodsPerYear: number;
}

export interface FireMortgageInputs {
  balance: number;
  interestRate: number;
  yearsRemaining: number;
  extraAnnualRepayment: number;
}

export interface FireAdjustment {
  label: string;
  kind: FireAdjustmentKind;
  person: number;
  fromYear: number;
  toYear: number | null;
  amount: number;
}

export interface FireTaxBracket {
  threshold: number;
  rate: number;
}

export interface FireMedicareSurchargeInputs {
  applies: boolean;
  tiers: FireTaxBracket[];
}

export interface FireDivision293Inputs {
  threshold: number;
  rate: number;
}

export interface FireReturnMix {
  frankedDividends: number;
  unfrankedIncome: number;
  discountedGains: number;
  undiscountedGains: number;
  unrealisedGains: number;
}

export const FIRE_RETURN_MIX_KEYS: ReadonlyArray<keyof FireReturnMix> = [
  'frankedDividends',
  'unfrankedIncome',
  'discountedGains',
  'undiscountedGains',
  'unrealisedGains',
];

/** How gains outside super are taxed: the 50% discount, or indexation from 1 July 2027. */
export interface FireCapitalGainsInputs {
  indexationFrom2027: boolean;
  minimumTaxRate: number;
}

export interface FireAgePensionLimits {
  maximumRate: number;
  assetsFreeHomeowner: number;
  assetsFreeNonHomeowner: number;
  incomeFree: number;
  deemingThreshold: number;
}

/** Age Pension rates and thresholds, a year; `couple` figures are combined. */
export interface FireAgePensionInputs {
  applies: boolean;
  homeowner: boolean;
  otherAssets: number;
  /** The Monize account that is the main home; picking one means homeowner. */
  homeAccountId?: string | null;
  /** Other Monize accounts the assets test leaves out. */
  exemptAccountIds?: string[];
  /** Monize accounts whose value counts on top of `otherAssets`, loans included. */
  otherAssetAccountIds?: string[];
  qualifyingAge: number;
  single: FireAgePensionLimits;
  couple: FireAgePensionLimits;
  assetsTaper: number;
  incomeTaper: number;
  deemingLowerRate: number;
  deemingUpperRate: number;
  workBonus: number;
}

export interface FireMinimumWithdrawal {
  fromAge: number;
  /** Fraction of the balance as the year opens. */
  rate: number;
}

export interface FireInputs {
  people: FirePersonInputs[];
  annualExpenses: number;
  inflationRate: number;
  growthRateAccumulation: number;
  growthRateBridge: number;
  growthRateRetirement: number;
  superMustLastToAge: number;
  mortgage: FireMortgageInputs | null;
  /** Monize loan and mortgage accounts repaid as well as `mortgage`. */
  homeLoanAccountIds?: string[];
  adjustments: FireAdjustment[];
  /** Years of part-time work from the FIRE year, at each `partTimeSalary`. */
  partTimeYears?: number;
  oneOffAmounts?: FireOneOffAmount[];
  taxBrackets: FireTaxBracket[];
  medicareLevyRate: number;
  /** Absent in scenarios saved before it existed: not applied. */
  medicareLevySurcharge?: FireMedicareSurchargeInputs;
  /** Absent in scenarios saved before it existed: not applied. */
  division293?: FireDivision293Inputs;
  concessionalCap: number;
  contributionsTaxRate: number;
  /** Tax on super earnings in retirement (pension phase). */
  superEarningsTaxRate: number;
  /** These four are absent in scenarios saved before they existed: the defaults apply. */
  superAccumulationTaxRate?: number;
  transferBalanceCap?: number;
  /** Least paid out of super in retirement a year, by age. */
  superMinimumWithdrawals?: FireMinimumWithdrawal[];
  capitalGains?: FireCapitalGainsInputs;
  agePension?: FireAgePensionInputs;
  frankingCreditRate: number;
  withdrawalGainShare: number;
  returnMix: FireReturnMix;
  firstPersonInvestmentShare: number;
}

export type FirePhase = 'WORKING' | 'BRIDGING' | 'SUPER_ACCESSIBLE';

/** One person's part of a year's figures; the household's are their sums. */
export interface FirePersonYear {
  salary: number;
  otherIncome: number;
  agePension: number;
  salaryChanges: number;
  otherIncomeChanges: number;
  salarySacrifice: number;
  incomeTax: number;
  medicareLevySurcharge: number;
  division293Tax: number;
  investmentTax: number;
  investmentGrowth: number;
  investmentIncomeTaxable: number;
  superGrowthBeforeTax: number;
  superEarningsTax: number;
  superGrowth: number;
  concessionalContributions: number;
  contributionsTax: number;
  nonConcessionalContributions: number;
  superContributions: number;
  superWithdrawals: number;
  /** The least that had to be withdrawn; part of `superWithdrawals`. */
  superMinimumWithdrawal: number;
  nonSuperInvested: number;
  nonSuperStart: number;
  nonSuperEnd: number;
  superStart: number;
  superEnd: number;
}

export interface FireYearRow {
  year: number;
  ages: number[];
  phase: FirePhase;
  expenses: number;
  mortgageRepayment: number;
  salary: number;
  otherIncome: number;
  /** One-off amounts received this year, added to savings. */
  oneOffAmount: number;
  agePension: number;
  /** What the Age Pension assets test counts; 0 before anyone is old enough. */
  agePensionAssets: number;
  /** How far the dated changes moved salary, other income and spending this year. */
  salaryChanges: number;
  otherIncomeChanges: number;
  expenseChanges: number;
  salarySacrifice: number;
  incomeTax: number;
  medicareLevySurcharge: number;
  division293Tax: number;
  investmentTax: number;
  investmentGrowth: number;
  /** The taxable part of the outside-super return paid out this year (franking grossed up, gains halved). */
  investmentIncomeTaxable: number;
  /** Super earnings before, and the tax on them; `superGrowth` is what is left. */
  superGrowthBeforeTax: number;
  superEarningsTax: number;
  superGrowth: number;
  /** Each dated change's amount this year, by input order; null where it does not apply. */
  adjustmentAmounts: (number | null)[];
  concessionalContributions: number;
  contributionsTax: number;
  nonConcessionalContributions: number;
  superContributions: number;
  superWithdrawals: number;
  /** The least that had to be withdrawn; part of `superWithdrawals`. */
  superMinimumWithdrawal: number;
  /** The year's surplus added to investments outside super; negative when drawn on. */
  nonSuperInvested: number;
  nonSuperStart: number;
  nonSuperEnd: number;
  superStart: number;
  superEnd: number;
  /** Each person's part, in the order of the inputs' people. */
  people: FirePersonYear[];
  bridgeRequired: number;
  superRequired: number;
  superAtPreservation: number;
  bridgeOk: boolean;
  superOk: boolean;
  combinedOk: boolean;
  lastsOk: boolean;
  shortfall: number;
}

/**
 * A safe withdrawal rate worked out from the plan: the most it could spend in
 * the retirement year, and that as a share of everything held as the year
 * opens. The Age Pension and other income pay for part of the spending.
 * `spending` null when not even spending nothing lasts, `rate` null too when
 * nothing is held.
 */
export interface FireWithdrawalRate {
  rate: number | null;
  spending: number | null;
}

export interface FireSummary {
  startYear: number;
  horizonEndYear: number;
  fireYear: number | null;
  yearsToFire: number | null;
  ageAtFire: number | null;
  preservationAge: number;
  preservationYear: number;
  /** Each person's own year of reaching their super, in input order. */
  superAccessYears: number[];
  /** First year any Age Pension is paid; null if never. */
  agePensionFromYear: number | null;
  superMustLastYear: number;
  nonSuperAtPreservation: number | null;
  fundsRunOutYear: number | null;
  fundsRunOutAge: number | null;
  additionalSuperHelps: boolean | null;
  /** At the expected returns, in the FIRE year; null when FIRE is not reached. */
  withdrawalRate: FireWithdrawalRate | null;
  realRates: { accumulation: number; bridge: number; retirement: number };
}

export interface FireProjection {
  summary: FireSummary;
  years: FireYearRow[];
  /** What each person's picked accounts are worth now, in input order. */
  linkedBalances: { nonSuper: number; super: number }[];
  /** What the accounts picked as other assets add to the Age Pension assets test. */
  linkedOtherAssets: number;
  /** The picked home loans as the projection read them. */
  linkedHomeLoans: FireHomeLoan[];
  /** The reporting currency the whole projection is in. */
  currency: string;
}

export interface FireScenario {
  id: string;
  name: string;
  inputs: FireInputs;
  createdAt: string;
  updatedAt: string;
}

/** What the owner actually spent lately; `window` null before a whole month. */
export type FireActualSpending =
  | { window: null }
  | {
      window: { from: string; to: string; months: number };
      currency: string;
      /** Net spending over the window, largest first; not a year's figure. */
      categories: { id: string | null; name: string; total: number }[];
      /** Currencies with no rate, whose spending is in no category's total. */
      missingCurrencies: string[];
    };

/** Where one scenario stood in one month (yyyy-MM). */
export interface FireProgressPoint {
  month: string;
  /** null when FIRE was not reached. */
  fireYear: number | null;
  fundsRunOutYear: number | null;
  /** Whether the assumptions differ from the point before. */
  assumptionsChanged: boolean;
}

export interface FireProgressReport {
  scenarios: {
    scenarioId: string;
    name: string;
    points: FireProgressPoint[];
  }[];
  /** Scenarios with nothing recorded this time; `reason` null for a fault. */
  notRecorded: { scenarioId: string; name: string; reason: string | null }[];
}

/** What the stress test assumes; every rate is a fraction. */
export interface FireAnalysisOptions {
  /** How far everything invested falls in the crash year, before inflation. */
  crashFall: number;
  /** The part held in shares when past markets are replayed. */
  shareOfShares: number;
  /** Spread of a random year's return around the expected one. */
  volatility: number;
}

/** How one run of the years after stopping work ended. */
export interface FireOutcome {
  /** First year spending could not be paid; null when the money lasted. */
  ranOutYear: number | null;
  ranOutAge: number | null;
  /** Everything still held when the run ends. */
  endBalance: number;
}

export interface FireRandomResult {
  runs: number;
  lasted: number;
  /** The oldest person's age when half the runs that ran out had done so. */
  medianRanOutAge: number | null;
  /** Total held at the start of each year: the 10th, 50th and 90th in 100. */
  bands: { year: number; low: number; middle: number; high: number }[];
  /** The most spending that lasts in each share of the runs, safest first. */
  ratesByChance: (FireWithdrawalRate & { chance: number })[];
  /**
   * The same runs judged only up to `year`, when super can first be reached;
   * null when it already can as full-time work stops.
   */
  untilPreservation: {
    year: number;
    lasted: number;
    ratesByChance: (FireWithdrawalRate & { chance: number })[];
  } | null;
}

/** Amounts are whole dollars; null where no amount up to the limit works. */
export interface FireTargets {
  /** Extra after-tax savings each working year. null too when none are left. */
  extraSavingsAYear: number | null;
  /** Or this much more invested outside super today. */
  extraToday: number | null;
  plannedSpending: number;
  /** Most yearly spending from the retirement year, before dated changes. */
  mostSpending: number | null;
  /**
   * Total needed at the retirement year, inside and outside super in the
   * proportions the plan expects to hold them.
   */
  fireNumber: number | null;
  /** At the expected returns: `mostSpending` over `expectedThen`. */
  withdrawalRate: FireWithdrawalRate;
  /** Lasting through every past run of markets; null when none is long enough. */
  pastMarketsRate: FireWithdrawalRate | null;
  /** `plannedSpending` over `expectedThen`, whether or not it lasts. */
  plannedRate: FireWithdrawalRate;
  /** Total the plan expects to hold by then. */
  expectedThen: number;
  heldNow: number;
  /** When saving could stop, and what is held by then. */
  coast: { year: number; balance: number } | null;
}

export interface FireAnalysis {
  retireYear: number;
  retireAge: number;
  /** The first year no longer tested. */
  endYear: number;
  expected: FireOutcome;
  crashes: (FireOutcome & { crashYear: number })[];
  /** World shares as from 2022, starting in the retirement year. */
  inflationShock: FireOutcome;
  history: {
    firstYear: number;
    lastYear: number;
    /** One per starting year with enough years after it; may be empty. */
    sequences: (FireOutcome & { marketYear: number })[];
  };
  random: FireRandomResult;
  targets: FireTargets;
}

/** `analysis` null when no year was chosen and FIRE is never reached. */
export interface FireAnalysisResult {
  analysis: FireAnalysis | null;
  currency: string;
}
