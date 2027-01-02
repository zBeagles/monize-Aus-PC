-- Interest-only period of an INTEREST_ONLY mortgage, in months from the first
-- payment (docs/specs/loan-period-reversion.md). Expand only and inert: the
-- column is nullable with no default, null keeps interest only for the whole
-- term, and nothing is backfilled.
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS interest_only_months INTEGER;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_interest_only_months_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_interest_only_months_check
  CHECK (
    interest_only_months IS NULL
    OR (interest_only_months > 0 AND mortgage_type = 'INTEREST_ONLY')
  );
