-- Where each saved FIRE scenario stood, one row a month
-- (docs/specs/fire-projection.md section 9), so the planner can show how the
-- FIRE year has moved. The projection itself is still never stored.
--
-- Expand only; idempotent: safe to run multiple times.

CREATE TABLE IF NOT EXISTS fire_progress (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scenario_id UUID NOT NULL REFERENCES fire_scenarios(id) ON DELETE CASCADE,
    -- The first day of the month the row is for.
    month DATE NOT NULL,
    -- NULL when the projection never reached FIRE.
    fire_year INTEGER,
    -- NULL when the money lasted to the end of the projection.
    funds_run_out_year INTEGER,
    -- Digest of the scenario's inputs, to tell a changed assumption from a
    -- changed balance. The inputs cannot be read back from it.
    inputs_fingerprint VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fire_progress_scenario_month
    ON fire_progress(scenario_id, month);
CREATE INDEX IF NOT EXISTS idx_fire_progress_user
    ON fire_progress(user_id);

DROP TRIGGER IF EXISTS update_fire_progress_updated_at ON fire_progress;
CREATE TRIGGER update_fire_progress_updated_at
  BEFORE UPDATE ON fire_progress
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE fire_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fire_progress_isolation ON fire_progress;
CREATE POLICY fire_progress_isolation ON fire_progress
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));
