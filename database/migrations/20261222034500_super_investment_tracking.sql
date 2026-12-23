-- Super funds with several investments (docs/specs/superannuation.md 5b):
-- the fund each marked account belongs to, and how that investment is tracked.
--
-- Expand only; idempotent: safe to run multiple times.

ALTER TABLE superannuation_funds ADD COLUMN IF NOT EXISTS fund_name VARCHAR(100);
ALTER TABLE superannuation_funds
    ADD COLUMN IF NOT EXISTS tracking_method VARCHAR(10) NOT NULL DEFAULT 'units';
ALTER TABLE superannuation_funds DROP CONSTRAINT IF EXISTS chk_superannuation_funds_method;
ALTER TABLE superannuation_funds
    ADD CONSTRAINT chk_superannuation_funds_method CHECK (tracking_method IN ('units', 'balance'));
