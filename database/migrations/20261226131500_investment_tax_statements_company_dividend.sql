-- A company's dividend statement goes to item 11 of the tax return and a
-- trust's to item 13 (docs/specs/investment-tax-statements.md). Existing
-- statements for a stock with franking credits and no trust-only figure are
-- company statements.
-- The backfill runs only with the column's creation, so a second pass cannot
-- overwrite a choice made since.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = 'investment_tax_statements'
           AND column_name = 'company_dividend'
    ) THEN
        ALTER TABLE investment_tax_statements
            ADD COLUMN company_dividend BOOLEAN NOT NULL DEFAULT false;

        UPDATE investment_tax_statements s
           SET company_dividend = true
          FROM securities sec
         WHERE sec.id = s.security_id
           AND sec.security_type = 'STOCK'
           AND s.franking_credits > 0
           AND s.net_capital_gain = 0
           AND s.total_capital_gains = 0
           AND s.assessable_foreign_income = 0
           AND s.other_net_foreign_income = 0
           AND s.foreign_income_tax_offset = 0
           AND s.amit_cost_base_increase = 0
           AND s.amit_cost_base_decrease = 0;
    END IF;
END $$;
