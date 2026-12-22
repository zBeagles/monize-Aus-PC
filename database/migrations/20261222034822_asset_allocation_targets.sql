-- The owner's target asset mix (docs/specs/target-allocation.md): one row per
-- owner, each entry an asset class and its share of the portfolio. What to buy
-- or sell is recomputed on every read and never stored.
--
-- Expand only; idempotent: safe to run multiple times.

CREATE TABLE IF NOT EXISTS asset_allocation_targets (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    targets JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS update_asset_allocation_targets_updated_at ON asset_allocation_targets;
CREATE TRIGGER update_asset_allocation_targets_updated_at
  BEFORE UPDATE ON asset_allocation_targets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE asset_allocation_targets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS asset_allocation_targets_isolation ON asset_allocation_targets;
CREATE POLICY asset_allocation_targets_isolation ON asset_allocation_targets
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));
