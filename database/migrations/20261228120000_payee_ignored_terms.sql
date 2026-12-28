-- Words or phrases the user wants removed from imported payee text (file import
-- and bank sync) before a payee is matched or created.
ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS payee_ignored_terms JSONB NOT NULL DEFAULT '[]';
