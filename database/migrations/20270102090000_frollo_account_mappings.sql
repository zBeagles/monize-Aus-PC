-- Which account each Frollo CSV account is imported into, remembered between
-- imports. Keyed by the Frollo account, value an account id or '' to leave it out.
ALTER TABLE user_preferences
    ADD COLUMN IF NOT EXISTS frollo_account_mappings JSONB NOT NULL DEFAULT '{}';
