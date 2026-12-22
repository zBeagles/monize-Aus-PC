-- Investment tax statements (docs/specs/investment-tax-statements.md): the
-- figures from a holding's end-of-financial-year tax statement (an annual
-- dividend statement or an AMIT member annual statement), one row per security
-- per investment account (HIN) per financial year. The Tax Summary uses a
-- statement in place of the cash distributions recorded for that holding in
-- that year: franking credits, capital gains, foreign income and the AMIT cost
-- base adjustment are never cash.
--
-- Expand only; idempotent: safe to run multiple times.

CREATE TABLE IF NOT EXISTS investment_tax_statements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    security_id UUID NOT NULL REFERENCES securities(id) ON DELETE CASCADE,
    financial_year INTEGER NOT NULL CHECK (financial_year BETWEEN 1900 AND 9999),
    non_primary_production_income NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (non_primary_production_income >= 0),
    franked_distributions NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (franked_distributions >= 0),
    franking_credits NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (franking_credits >= 0),
    tfn_amounts_withheld NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (tfn_amounts_withheld >= 0),
    net_capital_gain NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (net_capital_gain >= 0),
    total_capital_gains NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (total_capital_gains >= 0),
    assessable_foreign_income NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (assessable_foreign_income >= 0),
    other_net_foreign_income NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (other_net_foreign_income >= 0),
    foreign_income_tax_offset NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (foreign_income_tax_offset >= 0),
    amit_cost_base_increase NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (amit_cost_base_increase >= 0),
    amit_cost_base_decrease NUMERIC(24, 8) NOT NULL DEFAULT 0 CHECK (amit_cost_base_decrease >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_investment_tax_statements_holding_year
        UNIQUE (user_id, account_id, security_id, financial_year)
);

CREATE INDEX IF NOT EXISTS idx_investment_tax_statements_user_year
    ON investment_tax_statements(user_id, financial_year);
CREATE INDEX IF NOT EXISTS idx_investment_tax_statements_account
    ON investment_tax_statements(account_id);
CREATE INDEX IF NOT EXISTS idx_investment_tax_statements_security
    ON investment_tax_statements(security_id);

DROP TRIGGER IF EXISTS update_investment_tax_statements_updated_at ON investment_tax_statements;
CREATE TRIGGER update_investment_tax_statements_updated_at
  BEFORE UPDATE ON investment_tax_statements
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE investment_tax_statements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS investment_tax_statements_isolation ON investment_tax_statements;
CREATE POLICY investment_tax_statements_isolation ON investment_tax_statements
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));
