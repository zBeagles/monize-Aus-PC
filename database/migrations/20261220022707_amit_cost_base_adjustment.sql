-- AMIT cost base adjustment (docs/specs/amit-cost-base-adjustment.md)
--
-- An investment tax statement's AMIT increase and decrease move the holding's
-- cost base on the last day of its financial year. The statement owns one
-- non-cash investment transaction with the new COST_BASE_ADJUSTMENT action,
-- linked from the statement so a re-save updates it and a delete removes it.
--
-- ADD VALUE IF NOT EXISTS is idempotent, and the value is not used within this
-- migration, so running inside the migration runner's transaction is safe.

ALTER TYPE investment_action ADD VALUE IF NOT EXISTS 'COST_BASE_ADJUSTMENT';

ALTER TABLE investment_tax_statements
    ADD COLUMN IF NOT EXISTS adjustment_transaction_id UUID
        REFERENCES investment_transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_investment_tax_statements_adjustment
    ON investment_tax_statements(adjustment_transaction_id);
