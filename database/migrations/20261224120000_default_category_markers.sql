-- Default categories are hidden, never deleted (docs/specs/default-categories.md).
-- default_key names the entry of the default catalog a category is, so a renamed
-- one is still recognised; the backend marks existing rows and adds missing ones
-- when it starts. is_hidden takes a default category out of use.
-- Idempotent: every statement is guarded.

ALTER TABLE categories ADD COLUMN IF NOT EXISTS default_key VARCHAR(150);
ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE categories DROP CONSTRAINT IF EXISTS chk_categories_hidden_is_default;
ALTER TABLE categories ADD CONSTRAINT chk_categories_hidden_is_default
    CHECK (NOT is_hidden OR default_key IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_default_key
    ON categories(user_id, default_key) WHERE default_key IS NOT NULL;
