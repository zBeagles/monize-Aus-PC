import { TableRules, keep, mask, scale } from "./support-backup-rule-kinds";
import type { RefRule } from "./support-backup-integrity";

/**
 * The superannuation tables' and the investment tax statements'
 * de-identification rules (`docs/specs/superannuation.md`,
 * `docs/specs/investment-tax-statements.md`). Every column is structure: ids, a date,
 * category references, a currency, and two contribution caps that are figures
 * the law publishes rather than the owner's own money. Merged into the one
 * `RULES` map, so a column with no rule is still dropped.
 */
export const SUPERANNUATION_RULES: Record<string, TableRules> = {
  superannuation_funds: {
    id: keep,
    user_id: keep,
    account_id: keep,
    preservation_date: keep,
    fund_name: mask,
    tracking_method: keep,
    created_at: keep,
    updated_at: keep,
  },
  super_fund_options: {
    id: keep,
    user_id: keep,
    fund_id: keep,
    security_id: keep,
    position: keep,
    kind: keep,
    created_at: keep,
  },
  super_option_splits: {
    id: keep,
    user_id: keep,
    fund_id: keep,
    effective_date: keep,
    option_id: keep,
    percent: keep,
    created_at: keep,
  },
  super_option_rows: {
    id: keep,
    user_id: keep,
    transaction_id: keep,
    option_id: keep,
    created_at: keep,
  },
  super_option_switches: {
    id: keep,
    user_id: keep,
    fund_id: keep,
    switch_date: keep,
    sequence: keep,
    from_option_id: keep,
    to_option_id: keep,
    amount: scale,
    created_at: keep,
  },
  superannuation_settings: {
    id: keep,
    user_id: keep,
    concessional_cap: keep,
    non_concessional_cap: keep,
    currency_code: keep,
    employer_category_id: keep,
    salary_sacrifice_category_id: keep,
    personal_concessional_category_id: keep,
    non_concessional_category_id: keep,
    fees_category_id: keep,
    insurance_category_id: keep,
    tax_category_id: keep,
    created_at: keep,
    updated_at: keep,
  },
  // A holding's yearly tax statement (docs/specs/investment-tax-statements.md):
  // the owner's own money, scaled like every amount.
  investment_tax_statements: {
    id: keep,
    user_id: keep,
    account_id: keep,
    security_id: keep,
    financial_year: keep,
    non_primary_production_income: scale,
    franked_distributions: scale,
    franking_credits: scale,
    tfn_amounts_withheld: scale,
    net_capital_gain: scale,
    total_capital_gains: scale,
    assessable_foreign_income: scale,
    other_net_foreign_income: scale,
    foreign_income_tax_offset: scale,
    amit_cost_base_increase: scale,
    amit_cost_base_decrease: scale,
    company_dividend: keep,
    adjustment_transaction_id: keep,
    created_at: keep,
    updated_at: keep,
  },
};

/** A row whose fund, option or transaction did not travel is dropped. */
export const SUPERANNUATION_REFS: Record<string, RefRule[]> = {
  superannuation_funds: [
    { column: "account_id", refTable: "accounts", onMissing: "dropRow" },
  ],
  super_fund_options: [
    {
      column: "fund_id",
      refTable: "superannuation_funds",
      onMissing: "dropRow",
    },
    { column: "security_id", refTable: "securities", onMissing: "dropRow" },
  ],
  super_option_splits: [
    {
      column: "fund_id",
      refTable: "superannuation_funds",
      onMissing: "dropRow",
    },
    {
      column: "option_id",
      refTable: "super_fund_options",
      onMissing: "dropRow",
    },
  ],
  super_option_rows: [
    {
      column: "transaction_id",
      refTable: "transactions",
      onMissing: "dropRow",
    },
    {
      column: "option_id",
      refTable: "super_fund_options",
      onMissing: "dropRow",
    },
  ],
  super_option_switches: [
    {
      column: "fund_id",
      refTable: "superannuation_funds",
      onMissing: "dropRow",
    },
    {
      column: "from_option_id",
      refTable: "super_fund_options",
      onMissing: "dropRow",
    },
    {
      column: "to_option_id",
      refTable: "super_fund_options",
      onMissing: "dropRow",
    },
  ],
};
