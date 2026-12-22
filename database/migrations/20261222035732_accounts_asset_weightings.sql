-- What an investment account's cash balance is invested in, for the target
-- asset allocation (docs/specs/target-allocation.md): a super option or other
-- balance-only investment has no securities to read a class from. Same shape
-- as securities.asset_weightings; NULL means the balance is cash.
--
-- Expand only; idempotent: safe to run multiple times.

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS asset_weightings JSONB;
