/**
 * A holding's end-of-financial-year tax statement, mirrored from
 * `backend/src/investment-tax-statements/`
 * (docs/specs/investment-tax-statements.md): one per security per investment
 * account (HIN) per financial year. Every figure is in `currencyCode`, the
 * account's currency.
 */
export const STATEMENT_AMOUNT_FIELDS = [
  'nonPrimaryProductionIncome',
  'frankedDistributions',
  'frankingCredits',
  'tfnAmountsWithheld',
  'netCapitalGain',
  'totalCapitalGains',
  'assessableForeignIncome',
  'otherNetForeignIncome',
  'foreignIncomeTaxOffset',
  'amitCostBaseIncrease',
  'amitCostBaseDecrease',
] as const;

export type StatementAmountField = (typeof STATEMENT_AMOUNT_FIELDS)[number];

/** The tax return label each figure goes to; the AMIT figures have none. */
export const STATEMENT_RETURN_LABELS: Record<StatementAmountField, string | null> = {
  nonPrimaryProductionIncome: '13U',
  frankedDistributions: '13C',
  frankingCredits: '13Q',
  tfnAmountsWithheld: '13R',
  netCapitalGain: '18A',
  totalCapitalGains: '18H',
  assessableForeignIncome: '20E',
  otherNetForeignIncome: '20M',
  foreignIncomeTaxOffset: '20O',
  amitCostBaseIncrease: null,
  amitCostBaseDecrease: null,
};

/** Where a company's dividend statement differs: item 11, not item 13. */
const COMPANY_RETURN_LABELS: Partial<Record<StatementAmountField, string>> = {
  nonPrimaryProductionIncome: '11S',
  frankedDistributions: '11T',
  frankingCredits: '11U',
  tfnAmountsWithheld: '11V',
};

const COMPANY_FIELD_NAMES: Partial<Record<StatementAmountField, string>> = {
  nonPrimaryProductionIncome: 'unfrankedDividends',
  frankedDistributions: 'frankedDividends',
};

/** Whether the figure goes to a different label on a company's statement. */
export function isItemField(field: StatementAmountField): boolean {
  return field in COMPANY_RETURN_LABELS;
}

export function returnLabel(field: StatementAmountField, companyDividend: boolean): string | null {
  return (companyDividend ? COMPANY_RETURN_LABELS[field] : undefined) ?? STATEMENT_RETURN_LABELS[field];
}

/** The message key under `taxes.statements.fields`. */
export function fieldName(field: StatementAmountField, companyDividend: boolean): string {
  return (companyDividend ? COMPANY_FIELD_NAMES[field] : undefined) ?? field;
}

export type StatementAmounts = Record<StatementAmountField, number>;

export interface InvestmentTaxStatement extends StatementAmounts {
  id: string;
  accountId: string;
  accountName: string;
  currencyCode: string;
  securityId: string;
  securitySymbol: string;
  securityName: string;
  financialYear: number;
  /**
   * The non-cash "Cost Base Adjustment" row the AMIT figures add to the
   * holding on the last day of the year; null when they net to zero
   * (docs/specs/amit-cost-base-adjustment.md).
   */
  adjustmentTransactionId: string | null;
  /** The holding also has a return of capital in the same year (possible double count). */
  returnOfCapitalInYear: boolean;
  /** A company's dividend statement (item 11), not a trust's (item 13). */
  companyDividend: boolean;
}

export interface CreateInvestmentTaxStatementData extends Partial<StatementAmounts> {
  accountId: string;
  securityId: string;
  financialYear: number;
  companyDividend?: boolean;
}

export type UpdateInvestmentTaxStatementData = Partial<StatementAmounts> & { companyDividend?: boolean };

/** What the app could read from a statement PDF; nothing is saved by reading. */
export interface StatementPdfReading {
  amounts: Partial<StatementAmounts>;
  /** Figures the statement shows unclearly, left for the reader to type. */
  unclear: StatementAmountField[];
  financialYear: number | null;
  /** Upper-case words in the PDF, for matching the holding's code. */
  codes: string[];
  /** The statement's text, for matching the holding's name. */
  text: string;
}

/** The years an investment account needs a statement for a security. */
export interface HoldingPair {
  accountId: string;
  securityId: string;
  financialYears: number[];
}

/** One security's statements and what their AMIT figures did to its cost base. */
export interface SecurityCostBase {
  statements: InvestmentTaxStatement[];
  /** Signed, in the security's currency: negative lowered the cost base. */
  accounts: { accountId: string; amitEffect: number }[];
}
