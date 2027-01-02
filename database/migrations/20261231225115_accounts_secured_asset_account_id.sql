-- A loan, mortgage or line of credit may name the property (ASSET or OTHER account) it is
-- secured on. Many loans per account: a split home loan is two loan accounts on
-- one property. It replaces the asset's single accounts.linked_loan_account_id,
-- which stays (a later release drops it) but is no longer read or written.
--
-- Nullable; ON DELETE SET NULL so deleting the asset just unlinks its loans.
--
-- The old link is copied only in the run that adds the column, so a re-run can
-- never bring back a link the user has since removed.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'accounts'
       AND column_name = 'secured_asset_account_id'
  ) THEN
    ALTER TABLE accounts
      ADD COLUMN IF NOT EXISTS secured_asset_account_id UUID;

    -- A loan two assets pointed at takes the oldest of them.
    UPDATE accounts AS loan
       SET secured_asset_account_id = (
             SELECT asset.id FROM accounts AS asset
              WHERE asset.linked_loan_account_id = loan.id
                AND asset.user_id = loan.user_id
                AND asset.account_type IN ('ASSET', 'OTHER')
              ORDER BY asset.created_at, asset.id
              LIMIT 1
           )
     WHERE loan.account_type IN ('LOAN', 'MORTGAGE', 'LINE_OF_CREDIT')
       AND EXISTS (
             SELECT 1 FROM accounts AS asset
              WHERE asset.linked_loan_account_id = loan.id
                AND asset.user_id = loan.user_id
                AND asset.account_type IN ('ASSET', 'OTHER')
           );
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_accounts_secured_asset_account'
  ) THEN
    ALTER TABLE accounts
      ADD CONSTRAINT fk_accounts_secured_asset_account
      FOREIGN KEY (secured_asset_account_id) REFERENCES accounts(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS chk_accounts_secured_asset_not_self;
ALTER TABLE accounts
  ADD CONSTRAINT chk_accounts_secured_asset_not_self
  CHECK (secured_asset_account_id IS NULL OR secured_asset_account_id <> id);

CREATE INDEX IF NOT EXISTS idx_accounts_secured_asset_account_id
  ON accounts(secured_asset_account_id)
  WHERE secured_asset_account_id IS NOT NULL;
