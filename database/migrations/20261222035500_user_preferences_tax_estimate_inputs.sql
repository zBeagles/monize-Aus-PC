-- The tax estimate's answers (docs/specs/tax-estimate.md section 3), keyed
-- "<financial year>:<household member id or self>".
--
-- Expand only; idempotent: safe to run multiple times.

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS tax_estimate_inputs JSONB NOT NULL DEFAULT '{}';
