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
}

export interface CreateInvestmentTaxStatementData extends Partial<StatementAmounts> {
  accountId: string;
  securityId: string;
  financialYear: number;
}

export type UpdateInvestmentTaxStatementData = Partial<StatementAmounts>;

/** One security's statements and what their AMIT figures did to its cost base. */
export interface SecurityCostBase {
  statements: InvestmentTaxStatement[];
  /** Signed, in the security's currency: negative lowered the cost base. */
  accounts: { accountId: string; amitEffect: number }[];
}
