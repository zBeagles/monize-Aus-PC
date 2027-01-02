import type { StatementAmountField } from './investment-tax-statement';

/** The tax bill estimate's answers and figures (docs/specs/tax-estimate.md). */
export type TaxEstimateAmountField =
  | 'extraTaxWithheld'
  | 'paygInstalments'
  | 'extraIncome'
  | 'netCapitalGain'
  | 'extraDeductions'
  | 'reportableSuper'
  | 'reportableFringeBenefits'
  | 'netInvestmentLoss';

export interface TaxEstimateInputs extends Record<TaxEstimateAmountField, number> {
  withheldCategoryIds: string[];
  privateHospitalCover: boolean;
  hasSpouse: boolean;
  spouseIncome: number;
  dependentChildren: number;
  studyLoan: boolean;
  studyLoanBalance: number | null;
  earnsWages: boolean;
  workRelatedDeductions: number | null;
  /** For Division 293; null means the contributions recorded in super. */
  concessionalContributions: number | null;
  projectToFullYear: boolean;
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
  | 'unsupportedYear'
  | 'financialYearNotJuly'
  | 'currencyNotAud'
  | 'choosePerson'
  | 'missingRates'
  | 'notStarted';

export interface TaxBracket {
  threshold: number;
  rate: number;
}

export interface TaxYearRates {
  brackets: TaxBracket[];
  medicareLevyRate: number;
  medicareLowerThreshold: number;
}

/** A separate ATO assessment: in neither the total tax nor the balance. */
export interface TaxEstimateDivision293 {
  income: number;
  /** Null when unknown, and then so is `tax`. */
  contributions: number | null;
  typed: boolean;
  recorded: number | null;
  tax: number | null;
}

/** A row behind the recorded income or deductions. */
export interface TaxIncomeTransaction {
  id: string;
  /** The register transaction to open; null where the row has none. */
  transactionId: string | null;
  kind: 'income' | 'deduction' | 'withheld' | 'tfn' | 'franking';
  date: string;
  /** The payee, or the security for an investment row. */
  payee: string | null;
  description: string | null;
  categoryName: string;
  /** Its effect on taxable income, in AUD: a deduction is negative. */
  amount: number;
}

/** One investment tax statement's figures, in AUD at the person's share. */
export interface TaxStatementRow {
  id: string;
  security: string;
  account: string;
  companyDividend: boolean;
  amounts: Record<StatementAmountField, number>;
}

export interface TaxEstimate {
  statements: TaxStatementRow[];
  /** As recorded, never scaled by a projection. */
  incomeTransactions: TaxIncomeTransaction[];
  /** The rows behind the recorded tax already paid, as positive amounts. */
  taxPaidTransactions: TaxIncomeTransaction[];
  division293: TaxEstimateDivision293 | null;
  financialYear: number;
  /** The first year with rates and ledger records. */
  firstYear: number;
  rates: (TaxYearRates & { custom: boolean }) | null;
  studyLoanIncluded: boolean;
  startDate: string;
  endDate: string;
  householdMemberId: string | null;
  inputs: TaxEstimateInputs;
  saved: boolean;
  estimate: TaxEstimateLines | null;
  unavailable: { status: TaxEstimateUnavailableStatus; currencies: string[] } | null;
  projection: { daysElapsed: number; daysInYear: number } | null;
}
