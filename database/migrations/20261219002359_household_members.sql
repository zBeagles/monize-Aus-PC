-- Household members (docs/specs/household-members.md): the people in the
-- owner's household (for example a couple), so an account can belong to one of
-- them and the superannuation and tax pages can show figures per person.
-- accounts.household_member_id is nullable: NULL means joint or not assigned.
-- Deleting a member un-assigns their accounts (ON DELETE SET NULL).
--
-- Expand only; idempotent: safe to run multiple times.

CREATE TABLE IF NOT EXISTS household_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) > 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_household_members_user_name UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_household_members_user ON household_members(user_id);

DROP TRIGGER IF EXISTS update_household_members_updated_at ON household_members;
CREATE TRIGGER update_household_members_updated_at
  BEFORE UPDATE ON household_members
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE household_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS household_members_isolation ON household_members;
CREATE POLICY household_members_isolation ON household_members
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS household_member_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_accounts_household_member'
  ) THEN
    ALTER TABLE accounts
      ADD CONSTRAINT fk_accounts_household_member
      FOREIGN KEY (household_member_id) REFERENCES household_members(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_accounts_household_member_id
  ON accounts(household_member_id)
  WHERE household_member_id IS NOT NULL;
