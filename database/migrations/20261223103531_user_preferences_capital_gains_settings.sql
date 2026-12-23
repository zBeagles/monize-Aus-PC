-- Capital gains settings (docs/specs/capital-gains-tax.md section 10): the
-- capital losses carried in from earlier years, and which parcels each sale
-- is matched to.
--
-- Expand only; idempotent: safe to run multiple times.

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS capital_gains_settings JSONB NOT NULL DEFAULT '{}';
