-- The household member a category's income and expenses belong to in the Tax
-- Summary (docs/specs/household-members.md section 3). A joint bank account
-- cannot say whose salary it received, so outside investment accounts the
-- person comes from the category (or its nearest ancestor that names one).
-- NULL means not assigned. Deleting a member un-assigns their categories
-- (ON DELETE SET NULL).
--
-- Expand only; idempotent: safe to run multiple times.

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS household_member_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_categories_household_member'
  ) THEN
    ALTER TABLE categories
      ADD CONSTRAINT fk_categories_household_member
      FOREIGN KEY (household_member_id) REFERENCES household_members(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_categories_household_member_id
  ON categories(household_member_id)
  WHERE household_member_id IS NOT NULL;
