export class CategoryTotal {
  name: string;
  total: number;
}

/**
 * Totals in {@link TaxSummaryResponse.currency}. Each is `null` when any row
 * could not be converted -- a missing rate makes a tax total unknowable, never
 * smaller. The `known*` fields carry the part that did convert and are never to
 * be shown under a "Total" caption while the field above is `null`.
 */
export class TaxTotals {
  /**
   * Assessable income: categorized income, with each holding that has a tax
   * statement for the year counted by its statement's assessable figures
   * instead of its recorded distributions
   * (docs/specs/investment-tax-statements.md).
   */
  income: number | null;
  expenses: number | null;
  deductible: number | null;
  /** Expenses in the summary (not Tax excluded) that are not deductible. */
  nonDeductible: number | null;
  knownIncome: number;
  knownExpenses: number;
  knownDeductible: number;
  knownNonDeductible: number;
}

/** One counted statement, keyed like {@link TaxStatementTotals.figures}. */
export class TaxStatementRow {
  id: string;
  security: string;
  account: string;
  companyDividend: boolean;
  amounts: Record<string, number>;
}

/**
 * The year's investment tax statements, summed per figure in
 * {@link TaxSummaryResponse.currency} (docs/specs/investment-tax-statements.md
 * section 3). `figures` holds only the statements that converted; while
 * `complete` is false `assessableIncome` is `null`.
 */
export class TaxStatementTotals {
  /** How many statements are counted. */
  count: number;
  /** Each counted statement's own figures, converted and at the person's share. */
  rows: TaxStatementRow[];
  /** Each figure's sum, keyed by field (13U, 13C, 13Q, 13R, 18A, ...). */
  figures: Record<string, number>;
  /** The same sums over trust and fund statements only (item 13). */
  trustFigures: Record<string, number>;
  /** The same sums over company dividend statements only (item 11). */
  companyFigures: Record<string, number>;
  /** How many of `count` are company dividend statements. */
  companyCount: number;
  /**
   * Each statement's total (18H) and net (18A) capital gain, which can only be
   * taken apart one statement at a time (docs/specs/capital-gains-tax.md).
   */
  capitalGains: Array<{ total: number; net: number }>;
  /** 13U + 13C + 13Q + 18A + 20E: what the statements add to income. */
  assessableIncome: number | null;
  knownAssessableIncome: number;
  complete: boolean;
}

/**
 * One row behind the categorized income or deductions: a ledger transaction,
 * one of its split lines, or an investment distribution or charge.
 */
export class TaxIncomeTransaction {
  /** The row's own id, unique within one response. */
  id: string;
  /** The register transaction to open; `null` where the row has none. */
  transactionId: string | null;
  kind: "income" | "deduction" | "withheld" | "tfn" | "franking";
  /** `YYYY-MM-DD`. */
  date: string;
  /** The payee, or the security for an investment row. */
  payee: string | null;
  description: string | null;
  categoryName: string;
  /**
   * The row's effect on taxable income, in
   * {@link TaxSummaryResponse.currency} at the selected person's share.
   */
  amount: number;
}

export class TaxSummaryResponse {
  incomeBySource: CategoryTotal[];
  deductibleExpenses: CategoryTotal[];
  /** Expense categories neither Tax excluded nor Tax deductible. */
  nonDeductibleExpenses: CategoryTotal[];
  allExpenses: CategoryTotal[];
  totals: TaxTotals;
  taxStatements: TaxStatementTotals;
  /**
   * The rows that make up the categorized income and deductions, oldest first.
   * Tax statements are not rows and are not listed; rows with no rate are left
   * out, as they are of the totals.
   */
  incomeTransactions: TaxIncomeTransaction[];
  /**
   * The rows behind the tax already paid, as positive amounts: rows in the
   * withholding categories, and each tax statement's TFN amounts withheld and
   * franking credits.
   */
  taxPaidTransactions: TaxIncomeTransaction[];
  /**
   * Tax withheld from pay, present only when the caller named the categories
   * holding it; the rows that converted (`missingCurrencies` names the rest).
   */
  taxWithheld?: number;

  /**
   * Reporting currency every figure above is expressed in. The category lists
   * hold only the rows that converted when `missingCurrencies` is non-empty.
   */
  currency: string;

  /** Source currencies with no usable rate into {@link currency}. */
  missingCurrencies: string[];

  /** How many rows were left out because their currency had no rate. */
  excludedCount: number;

  /** The financial year reported, named by the calendar year it ends in. */
  financialYear: number;

  /** The user's financial year start month (1-12) the range was built from. */
  financialYearStartMonth: number;

  /** First day of the financial year, `YYYY-MM-DD`. */
  startDate: string;

  /** Last day of the financial year, `YYYY-MM-DD`. */
  endDate: string;

  /**
   * The household member the figures are for, or `null` for everyone. One
   * person's figures take their own accounts whole and an equal share of
   * every joint or unassigned account (docs/specs/household-members.md).
   */
  householdMemberId: string | null;

  /**
   * How many people a joint or unassigned account was split between in one
   * person's view; `null` in everyone's view.
   */
  jointSplitBetween: number | null;
}
