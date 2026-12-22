/**
 * The figures an investment tax statement records
 * (docs/specs/investment-tax-statements.md section 2), written once: the
 * entity's columns, the DTO's fields, the Tax Summary's sums and the support
 * backup's rules all read this list.
 */
export const STATEMENT_AMOUNT_FIELDS = [
  "nonPrimaryProductionIncome",
  "frankedDistributions",
  "frankingCredits",
  "tfnAmountsWithheld",
  "netCapitalGain",
  "totalCapitalGains",
  "assessableForeignIncome",
  "otherNetForeignIncome",
  "foreignIncomeTaxOffset",
  "amitCostBaseIncrease",
  "amitCostBaseDecrease",
] as const;

export type StatementAmountField = (typeof STATEMENT_AMOUNT_FIELDS)[number];

/** Every statement figure, keyed by field. */
export type StatementAmounts = Record<StatementAmountField, number>;

/** The column each figure is stored in. */
export const STATEMENT_AMOUNT_COLUMNS: Record<StatementAmountField, string> = {
  nonPrimaryProductionIncome: "non_primary_production_income",
  frankedDistributions: "franked_distributions",
  frankingCredits: "franking_credits",
  tfnAmountsWithheld: "tfn_amounts_withheld",
  netCapitalGain: "net_capital_gain",
  totalCapitalGains: "total_capital_gains",
  assessableForeignIncome: "assessable_foreign_income",
  otherNetForeignIncome: "other_net_foreign_income",
  foreignIncomeTaxOffset: "foreign_income_tax_offset",
  amitCostBaseIncrease: "amit_cost_base_increase",
  amitCostBaseDecrease: "amit_cost_base_decrease",
};

/**
 * The figures that are assessable income (spec TS-2): 13U + 13C + 13Q + 18A +
 * 20E. 18H (before discounts) and 20M (inside 20E) are reported, not added;
 * 13R and 20O are credits and offsets.
 */
export const ASSESSABLE_INCOME_FIELDS: readonly StatementAmountField[] = [
  "nonPrimaryProductionIncome",
  "frankedDistributions",
  "frankingCredits",
  "netCapitalGain",
  "assessableForeignIncome",
];

/** A statement with every figure zero. */
export function zeroStatementAmounts(): StatementAmounts {
  return Object.fromEntries(
    STATEMENT_AMOUNT_FIELDS.map((field) => [field, 0]),
  ) as StatementAmounts;
}
