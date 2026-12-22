-- Loan interest accrual (docs/specs/loan-daily-interest.md): how a loan or
-- mortgage charges interest. 'DAILY' (the default) accrues annual rate / 365 on
-- each day's balance less offsets and charges the sum once per instalment;
-- 'MONTHLY' prices each instalment once at annual rate / periods per year.
-- Every existing loan becomes DAILY through the default.
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS interest_accrual VARCHAR(8) NOT NULL DEFAULT 'DAILY';
