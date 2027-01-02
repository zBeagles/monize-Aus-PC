/**
 * The answers and figures of the tax bill estimate
 * (docs/specs/tax-estimate.md). Amounts are in AUD.
 */
import type {
  TaxIncomeTransaction,
  TaxStatementRow,
} from "../built-in-reports/dto";

export const TAX_ESTIMATE_AMOUNT_FIELDS = [
  "extraTaxWithheld",
  "paygInstalments",
  "extraIncome",
  "netCapitalGain",
  "extraDeductions",
  "reportableSuper",
  "reportableFringeBenefits",
  "netInvestmentLoss",
] as const;

export type TaxEstimateAmountField =
  (typeof TAX_ESTIMATE_AMOUNT_FIELDS)[number];

export interface TaxEstimateInputs extends Record<
  TaxEstimateAmountField,
  number
> {
  withheldCategoryIds: string[];
  privateHospitalCover: boolean;
  hasSpouse: boolean;
  spouseIncome: number;
  dependentChildren: number;
  studyLoan: boolean;
  /** `null` when the balance is not given: the repayment is not capped. */
  studyLoanBalance: number | null;
  earnsWages: boolean;
  /** `null` means every recorded deduction is work-related. */
  workRelatedDeductions: number | null;
  /** For Division 293; `null` means the contributions recorded in super. */
  concessionalContributions: number | null;
  projectToFullYear: boolean;
}

export function defaultTaxEstimateInputs(): TaxEstimateInputs {
  return {
    withheldCategoryIds: [],
    extraTaxWithheld: 0,
    paygInstalments: 0,
    extraIncome: 0,
    netCapitalGain: 0,
    extraDeductions: 0,
    reportableSuper: 0,
    reportableFringeBenefits: 0,
    netInvestmentLoss: 0,
    privateHospitalCover: true,
    hasSpouse: false,
    spouseIncome: 0,
    dependentChildren: 0,
    studyLoan: false,
    studyLoanBalance: null,
    earnsWages: true,
    workRelatedDeductions: null,
    concessionalContributions: null,
    projectToFullYear: true,
  };
}

/** What the ledger and the year's tax statements hold, before projection. */
export interface LedgerTaxFigures {
  categoryIncome: number;
  statementIncome: number;
  recordedDeductions: number;
  recordedWithheld: number;
  frankingCredits: number;
  tfnWithheld: number;
  foreignTaxOffset: number;
}

export interface TaxEstimateLines {
  categoryIncome: number;
  statementIncome: number;
  otherIncome: number;
  netCapitalGain: number;
  income: number;
  recordedDeductions: number;
  otherDeductions: number;
  standardDeductionTopUp: number;
  taxableIncome: number;
  incomeTax: number;
  lowIncomeOffset: number;
  medicareLevy: number;
  medicareSurcharge: number;
  otherLevies: number;
  foreignTaxOffset: number;
  studyLoanRepayment: number;
  totalTax: number;
  taxWithheld: number;
  tfnWithheld: number;
  paygInstalments: number;
  frankingCredits: number;
  totalPaid: number;
  /** Positive is a bill, negative a refund. */
  balance: number;
}

export type TaxEstimateUnavailableStatus =
  | "unsupportedYear"
  | "financialYearNotJuly"
  | "currencyNotAud"
  | "choosePerson"
  | "missingRates"
  | "notStarted";

/**
 * Division 293 tax, a separate ATO assessment: it is in neither `totalTax`
 * nor `balance` (docs/specs/super-carry-forward-and-division-293.md).
 */
export interface TaxEstimateDivision293 {
  /** Taxable income, reportable fringe benefits and net investment loss. */
  income: number;
  /** The concessional contributions counted; `null` when unknown. */
  contributions: number | null;
  typed: boolean;
  /** The recorded total behind the figure, before any excess is taken off. */
  recorded: number | null;
  /** `null` while the contributions are unknown. */
  tax: number | null;
}

/** One year's brackets and levy rate: the legislated ones unless replaced. */
export interface TaxEstimateYearRates {
  brackets: { threshold: number; rate: number }[];
  medicareLevyRate: number;
  medicareLowerThreshold: number;
}

export interface TaxEstimateResponse {
  financialYear: number;
  /** The first financial year with rates and ledger records. */
  firstYear: number;
  /** `null` for a year no rates are held for. */
  rates: (TaxEstimateYearRates & { custom: boolean }) | null;
  /** False where study loan repayments are not worked out for the year. */
  studyLoanIncluded: boolean;
  startDate: string;
  endDate: string;
  householdMemberId: string | null;
  inputs: TaxEstimateInputs;
  /** False while the answers are defaults or copied from the year before. */
  saved: boolean;
  estimate: TaxEstimateLines | null;
  unavailable: {
    status: TaxEstimateUnavailableStatus;
    currencies: string[];
  } | null;
  /** `null` with no estimate, and for a year before the tax applied. */
  division293: TaxEstimateDivision293 | null;
  /**
   * The rows behind the recorded income and deductions, as recorded (not
   * scaled by a projection). Empty when there is no estimate.
   */
  incomeTransactions: TaxIncomeTransaction[];
  /** The year's investment tax statements, one each. */
  statements: TaxStatementRow[];
  /** The rows behind the recorded tax already paid, likewise unscaled. */
  taxPaidTransactions: TaxIncomeTransaction[];
  /** Present only when recorded figures were scaled to a full year. */
  projection: { daysElapsed: number; daysInYear: number } | null;
}
