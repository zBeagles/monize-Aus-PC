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

-- A fixed-rate period still running ends its repayments
-- (docs/specs/loan-period-reversion.md): the linked schedule takes the day
-- before term_end_date as its end date, or keeps an earlier one. Only active
-- schedules of mortgages with a stated term and a period ending in the future;
-- an expired period is left alone. Re-running changes nothing.
UPDATE scheduled_transactions AS s
   SET end_date = LEAST(s.end_date, a.term_end_date - 1),
       is_active = s.next_due_date <= LEAST(s.end_date, a.term_end_date - 1)
  FROM accounts AS a
 WHERE a.scheduled_transaction_id = s.id
   AND a.user_id = s.user_id
   AND a.account_type = 'MORTGAGE'
   AND a.term_months > 0
   AND a.term_end_date > CURRENT_DATE
   AND s.is_active;
