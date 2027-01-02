-- Automatic sign warning preference
--
-- When an amount's sign is converted by its category's Automatic sign, the
-- transaction form shows a notice saying so, unless this is switched off. On by
-- default, so a new user sees the notice the first time it happens.

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS automatic_sign_warning_enabled BOOLEAN NOT NULL DEFAULT true;
