-- A payee may name a default destination account (issue 147): picking the
-- payee on a new transaction or schedule opens it as a transfer to that
-- account. Deleting the account clears the setting.
-- Idempotent: every statement is IF NOT EXISTS.

ALTER TABLE payees
    ADD COLUMN IF NOT EXISTS default_transfer_account_id UUID
    REFERENCES accounts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payees_default_transfer_account
    ON payees(default_transfer_account_id);
