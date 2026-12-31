-- Dismissed Bills & Deposits and rule suggestions. The suggestion as it read is
-- kept so it can be reviewed and acted on later; a row expires after three
-- years, when the suggestion may be offered again.
--
-- Expand only; idempotent: safe to run multiple times.

CREATE TABLE IF NOT EXISTS suggestion_dismissals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(10) NOT NULL,
    signature VARCHAR(500) NOT NULL,
    snapshot JSONB NOT NULL,
    dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT ck_suggestion_dismissals_kind CHECK (kind IN ('bill', 'rule')),
    CONSTRAINT uq_suggestion_dismissals_user_signature UNIQUE (user_id, signature)
);

ALTER TABLE suggestion_dismissals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS suggestion_dismissals_isolation ON suggestion_dismissals;
CREATE POLICY suggestion_dismissals_isolation ON suggestion_dismissals
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));
