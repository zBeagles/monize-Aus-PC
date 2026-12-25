-- Carry-forward concessional cap
-- (docs/specs/super-carry-forward-and-division-293.md): the total super
-- balances and unused amounts the owner types, which the ledger cannot supply.
--
-- Expand only; idempotent: safe to run multiple times.

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS super_carry_forward JSONB NOT NULL DEFAULT '{}';
