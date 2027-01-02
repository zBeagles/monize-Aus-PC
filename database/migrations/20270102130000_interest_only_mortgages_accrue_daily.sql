-- Interest Only mortgages are always charged by the day
-- (docs/specs/loan-daily-interest.md).
UPDATE accounts
   SET interest_accrual = 'DAILY'
 WHERE account_type = 'MORTGAGE'
   AND mortgage_type = 'INTEREST_ONLY'
   AND interest_accrual <> 'DAILY';
