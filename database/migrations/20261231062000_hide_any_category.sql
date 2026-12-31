-- Any category can be hidden from the selection lists, not only a default one
-- (docs/specs/default-categories.md).
ALTER TABLE categories DROP CONSTRAINT IF EXISTS chk_categories_hidden_is_default;
