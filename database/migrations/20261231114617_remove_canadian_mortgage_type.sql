-- Remove the CANADIAN_FIXED mortgage type, which has no Australian product.
-- An account that carries it becomes ANNUITY (principal and interest), and the
-- CHECK constraints stop accepting it.
UPDATE accounts SET mortgage_type = 'ANNUITY' WHERE mortgage_type = 'CANADIAN_FIXED';

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_mortgage_type_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_mortgage_type_check
    CHECK (mortgage_type IN ('ANNUITY', 'LINEAR', 'INTEREST_ONLY'));

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_payment_amount_method_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_payment_amount_method_check
    CHECK (payment_amount IS NULL OR mortgage_type IS NULL OR mortgage_type = 'ANNUITY');
