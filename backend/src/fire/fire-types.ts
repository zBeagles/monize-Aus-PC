/**
 * The FIRE projection's inputs and outputs (docs/specs/fire-projection.md).
 * Every figure is in today's dollars; every rate is a fraction (0.08 = 8%).
 * Nothing here is fetched: the owner supplies every assumption.
 */

export const FIRE_ADJUSTMENT_KINDS = [
  "EXPENSE",
  "SALARY",
  "OTHER_INCOME",
] as const;
export type FireAdjustmentKind = (typeof FIRE_ADJUSTMENT_KINDS)[number];

export interface FirePersonInputs {
  name: string;
  /** yyyy-MM-dd; decides the age each year and the preservation age. */
  birthDate: string;
  /** Overrides the preservation age the birth date gives; null uses the table. */
  preservationAgeOverride: number | null;
  /**
   * Investments outside super held outside Monize (not the equity in the
   * home), added to the current value of `nonSuperAccountIds`.
   */
  nonSuperBalance: number;
  /** Super held outside Monize, added to the current value of `superAccountIds`. */
  superBalance: number;
  /**
   * The person's Monize accounts whose current value counts as investments
   * outside super. Absent in scenarios saved before accounts could be picked.
   */
  nonSuperAccountIds?: string[];
  /** The person's Monize accounts (usually super funds) whose value counts as super. */
  superAccountIds?: string[];
  /** Gross salary before salary sacrifice, excluding employer super. */
  salary: number;
  /** Pre-tax income that continues after FIRE: a pension, net rent. */
  otherIncome: number;
  employerSuperRate: number;
  /** Extra concessional (salary sacrifice), as a fraction of salary. */
  salarySacrificeRate: number;
  /** After-tax (non-concessional) contributions, as a fraction of salary. */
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

export interface FireMedicareSurchargeInputs {
  /** False when the household has private hospital cover: no surcharge. */
  applies: boolean;
  /**
   * Rates by income (the single thresholds for one person, the family ones
   * for a couple, who are tested on their combined income). The highest
   * threshold below the income sets the rate on the whole income.
   */
  tiers: FireTaxBracket[];
}

export interface FireDivision293Inputs {
  threshold: number;
  rate: number;
}

export interface FireMortgageInputs {
  balance: number;
  interestRate: number;
  yearsRemaining: number;
  extraAnnualRepayment: number;
}

/** A home loan read from a Monize account, as it stands today. */
export interface FireHomeLoan {
  id: string;
  name: string;
  /** Owed now. */
  balance: number;
  /** A year, as a fraction. */
  interestRate: number;
  /** In the loan's offset accounts now; held level. */
  offsetBalance: number;
  /**
   * What of that each person's picked accounts put into the plan's money
   * outside super; the part offsetting the loan earns no growth.
   */
  offsetInPlan?: number[];
  /** Each instalment, any standing extra repayment included. */
  repayment: number;
  periodsPerYear: number;
}

/** A change added to a base figure for each year from `fromYear` to `toYear`. */
export interface FireAdjustment {
  label: string;
  kind: FireAdjustmentKind;
  /** Which person a SALARY or OTHER_INCOME change belongs to (0 or 1). */
  person: number;
  fromYear: number;
  /** Inclusive; null means every year from `fromYear` on. */
  toYear: number | null;
  /** Added each year; negative lowers the base figure. */
  amount: number;
}

/** `rate` applies to each dollar of taxable income above `threshold`. */
export interface FireTaxBracket {
  threshold: number;
  rate: number;
}

/** How the non-super portfolio's return arrives, as fractions summing to 1. */
export interface FireReturnMix {
  frankedDividends: number;
  unfrankedIncome: number;
  discountedGains: number;
  undiscountedGains: number;
  unrealisedGains: number;
}

/**
 * How capital gains outside super are taxed. With `indexationFrom2027` off,
 * the 50% discount applies to every year.
 */
export interface FireCapitalGainsInputs {
  /** The 50% discount for gains to 30 June 2027, an indexed cost base after. */
  indexationFrom2027: boolean;
  /** Least tax on a gain accrued from 1 July 2027, as a fraction of it. */
  minimumTaxRate: number;
}

/** Age Pension figures that differ for a single person and a couple, a year. */
export interface FireAgePensionLimits {
  /** The full pension with supplements; for a couple, both together. */
  maximumRate: number;
  assetsFreeHomeowner: number;
  assetsFreeNonHomeowner: number;
  incomeFree: number;
  /** Financial assets up to this are deemed at the lower rate. */
  deemingThreshold: number;
}

export interface FireAgePensionInputs {
  applies: boolean;
  homeowner: boolean;
  /** Assessable assets outside the planner: a car, contents. Not the home. */
  otherAssets: number;
  /**
   * Picked bank, cash and investment accounts, which the income test deems
   * as well. Set by the server from those accounts, never by the client.
   */
  otherFinancialAssets?: number;
  /**
   * The Monize account that is the main home, which the assets test leaves
   * out. Picking one makes the household homeowners.
   */
  homeAccountId?: string | null;
  /** Other Monize accounts the assets test leaves out, such as a prepaid funeral. */
  exemptAccountIds?: string[];
  /**
   * Monize accounts whose current value the assets test counts on top of
   * `otherAssets`: a car, another property, and any loan secured on one.
   */
  otherAssetAccountIds?: string[];
  qualifyingAge: number;
  single: FireAgePensionLimits;
  couple: FireAgePensionLimits;
  /** Pension lost a year for each dollar of assets over the free area. */
  assetsTaper: number;
  /** Pension lost for each dollar of income over the free area. */
  incomeTaper: number;
  deemingLowerRate: number;
  deemingUpperRate: number;
  /** Salary a year the income test ignores, for someone of pension age. */
  workBonus: number;
}

/** The least paid out of pension-phase super a year, from an age on. */
export interface FireMinimumWithdrawal {
  fromAge: number;
  /** Fraction of the balance as the year opens. */
  rate: number;
}

export interface FireInputs {
  people: FirePersonInputs[];
  /** Household spending, excluding mortgage repayments. */
  annualExpenses: number;
  inflationRate: number;
  /** Nominal growth while working. */
  growthRateAccumulation: number;
  /** Nominal growth from FIRE until super can be reached. */
  growthRateBridge: number;
  /** Nominal growth once super can be reached. */
  growthRateRetirement: number;
  /** Age of the oldest person by which super alone must have lasted. */
  superMustLastToAge: number;
  mortgage: FireMortgageInputs | null;
  /** Monize loan and mortgage accounts repaid as well as `mortgage`. */
  homeLoanAccountIds?: string[];
  /** Those accounts as they stand; set by the server, never by the client. */
  homeLoans?: FireHomeLoan[];
  adjustments: FireAdjustment[];
  /** Years of part-time work from the FIRE year, at each `partTimeSalary`. */
  partTimeYears?: number;
  oneOffAmounts?: FireOneOffAmount[];
  taxBrackets: FireTaxBracket[];
  medicareLevyRate: number;
  /**
   * The Medicare levy surcharge for a household without private hospital
   * cover. Absent in scenarios saved before it existed: not applied.
   */
  medicareLevySurcharge?: FireMedicareSurchargeInputs;
  /**
   * Division 293: extra tax on concessional contributions once income plus
   * those contributions passes the threshold. Absent: not applied.
   */
  division293?: FireDivision293Inputs;
  concessionalCap: number;
  contributionsTaxRate: number;
  /** Tax on super earnings once retired and drawing on super (pension phase). */
  superEarningsTaxRate: number;
  /**
   * Tax on super earnings until then (accumulation phase), and on whatever
   * the transfer balance cap keeps out of pension phase. Absent in scenarios
   * saved before it existed: the default applies.
   */
  superAccumulationTaxRate?: number;
  /** Most super each person can move into pension phase. Absent: the default. */
  transferBalanceCap?: number;
  /**
   * The minimum yearly withdrawal from super in pension phase, by age.
   * Absent in scenarios saved before it existed: the default applies.
   */
  superMinimumWithdrawals?: FireMinimumWithdrawal[];
  /** Absent in scenarios saved before it existed: the default applies. */
  capitalGains?: FireCapitalGainsInputs;
  /** Absent in scenarios saved before it existed: the default applies. */
  agePension?: FireAgePensionInputs;
  /** The company tax rate a franking credit carries. */
  frankingCreditRate: number;
  /**
   * Share of the investments outside super that is unrealised capital gain
   * today. Under indexation the projection carries it forward from here;
   * with the 50% discount throughout, every withdrawal realises this share.
   */
  withdrawalGainShare: number;
  returnMix: FireReturnMix;
  /** Share of each year's surplus invested in the first person's name. */
  firstPersonInvestmentShare: number;
}

export type FirePhase = "WORKING" | "BRIDGING" | "SUPER_ACCESSIBLE";

/**
 * One person's share of a year's figures, in the order of `inputs.people`.
 * Each household figure on `FireYearRow` of the same name is the sum of these;
 * spending and the mortgage are the household's and have no per-person part.
 */
export interface FirePersonYear {
  salary: number;
  otherIncome: number;
  /** Age Pension received; not taxed. */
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
  /**
   * Concessional contributions (employer super guarantee plus salary
   * sacrifice), before the contributions tax taken on deposit.
   */
  concessionalContributions: number;
  /** The contributions tax on `concessionalContributions`. */
  contributionsTax: number;
  /** Non-concessional (after income tax) contributions; not taxed on deposit. */
  nonConcessionalContributions: number;
  /** Concessional less contributions tax plus non-concessional. */
  superContributions: number;
  superWithdrawals: number;
  /** The least that had to be withdrawn; part of `superWithdrawals`. */
  superMinimumWithdrawal: number;
  /** Savings added to (positive) or drawn from (negative) investments outside super. */
  nonSuperInvested: number;
  nonSuperStart: number;
  nonSuperEnd: number;
  superStart: number;
  superEnd: number;
}

export interface FireYearRow {
  year: number;
  /** Each person's age in the year (year minus birth year). */
  ages: number[];
  phase: FirePhase;
  expenses: number;
  mortgageRepayment: number;
  salary: number;
  otherIncome: number;
  /**
   * The household's Age Pension. Paid untaxed: the seniors offset, which the
   * planner does not model, covers a pension with little other income.
   */
  agePension: number;
  /**
   * What the Age Pension assets test counts as the year opens; 0 in a year
   * nobody is old enough to be tested.
   */
  agePensionAssets: number;
  /** One-off amounts received this year, added to savings. */
  oneOffAmount: number;
  /**
   * How far this year's dated changes moved `salary`, `otherIncome` and
   * `expenses`: each figure less what it would be with no change applied.
   * A salary change counts for nothing once retired, and a change cannot
   * take salary or spending below zero.
   */
  salaryChanges: number;
  otherIncomeChanges: number;
  expenseChanges: number;
  /** Salary sacrificed into super before tax. */
  salarySacrifice: number;
  /** Tax on salary and other income alone, with the Medicare levy. */
  incomeTax: number;
  /**
   * The Medicare levy surcharge on the whole taxable income, the investment
   * return's taxable part included; paid from savings.
   */
  medicareLevySurcharge: number;
  /**
   * Division 293 tax on concessional contributions, tested on income with
   * the investment return's taxable part; paid from savings.
   */
  division293Tax: number;
  /**
   * The extra tax the outside-super investment return adds on top of that
   * income, worked through each person's own brackets, less the franking
   * credits it carries.
   */
  investmentTax: number;
  /** Outside-super investment earnings before tax. */
  investmentGrowth: number;
  /**
   * The taxable part of the outside-super return paid out this year: franked
   * dividends grossed up by their credits, unfranked income, realised gains
   * (discount-eligible ones halved) and half the gain a withdrawal realises.
   * Unrealised growth is not in it.
   */
  investmentIncomeTaxable: number;
  /** Super earnings before the super earnings tax. */
  superGrowthBeforeTax: number;
  /** The super earnings tax on `superGrowthBeforeTax`. */
  superEarningsTax: number;
  /** Super earnings after the super earnings tax. */
  superGrowth: number;
  /**
   * Each dated change's amount in this year, in the order of
   * `inputs.adjustments`; null where the change does not apply.
   */
  adjustmentAmounts: (number | null)[];
  /**
   * Concessional contributions (employer super guarantee plus salary
   * sacrifice), before the contributions tax taken on deposit.
   */
  concessionalContributions: number;
  /** The contributions tax on `concessionalContributions`. */
  contributionsTax: number;
  /** Non-concessional (after income tax) contributions; not taxed on deposit. */
  nonConcessionalContributions: number;
  /** Concessional less contributions tax plus non-concessional. */
  superContributions: number;
  superWithdrawals: number;
  /** The least that had to be withdrawn; part of `superWithdrawals`. */
  superMinimumWithdrawal: number;
  /**
   * The year's surplus added to investments outside super, split between the
   * people by `firstPersonInvestmentShare`; negative when spending drew on them.
   */
  nonSuperInvested: number;
  nonSuperStart: number;
  nonSuperEnd: number;
  superStart: number;
  superEnd: number;
  /** Each person's part of the figures above. */
  people: FirePersonYear[];
  /**
   * Outside-super sum that must exist now to fund the years until super can
   * be reached: the first person's, and then, less the first person's super,
   * the second's.
   */
  bridgeRequired: number;
  /**
   * The smallest sum that, held when super is first reached, lasts to
   * `superMustLastToAge` with the Age Pension that sum itself would bring.
   * It does not depend on what the household is on track to hold, except
   * that a partner's super the pension's tests still leave out lowers it.
   */
  superRequired: number;
  /**
   * Everyone's super grown, after its earnings tax, to the year super is
   * first reached. A second person's is counted at what it will be worth
   * when they reach it, brought back to that year.
   */
  superAtPreservation: number;
  bridgeOk: boolean;
  superOk: boolean;
  combinedOk: boolean;
  /** No year goes short when retiring then, to the age super must last to. */
  lastsOk: boolean;
  /** Spending no balance could fund this year; 0 when fully funded. */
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
  /** null when FIRE is not reached by the horizon. */
  fireYear: number | null;
  yearsToFire: number | null;
  ageAtFire: number | null;
  /** The age and year at which the first person can reach their super. */
  preservationAge: number;
  preservationYear: number;
  /** Each person's own year of reaching their super, in input order. */
  superAccessYears: number[];
  /** First year any Age Pension is paid; null if never. */
  agePensionFromYear: number | null;
  /** The year the oldest person reaches `superMustLastToAge`. */
  superMustLastYear: number;
  /** Outside-super balance at the start of the preservation year. */
  nonSuperAtPreservation: number | null;
  /** First year after FIRE that spending could not be funded; null if never. */
  fundsRunOutYear: number | null;
  fundsRunOutAge: number | null;
  /**
   * True when, in the FIRE year, outside investments covered the bridge but
   * super alone fell short: more super contributions would help. null when
   * FIRE is not reached.
   */
  additionalSuperHelps: boolean | null;
  /** At the expected returns, in the FIRE year; null when FIRE is not reached. */
  withdrawalRate: FireWithdrawalRate | null;
  realRates: {
    accumulation: number;
    bridge: number;
    retirement: number;
  };
}

export interface FireProjection {
  summary: FireSummary;
  years: FireYearRow[];
}

/** What each person's picked Monize accounts are worth now, in the reporting currency. */
export interface FireLinkedBalance {
  nonSuper: number;
  super: number;
}

/** A projection as the API answers it: with the account values it started from. */
export interface FireProjectionResult extends FireProjection {
  /** One per person, in input order. */
  linkedBalances: FireLinkedBalance[];
  /** What the accounts picked as other assets add to the assets test, less loans. */
  linkedOtherAssets: number;
  /** The picked home loans as the projection read them. */
  linkedHomeLoans: FireHomeLoan[];
  /** The currency the linked balances (and the whole projection) are in. */
  currency: string;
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
