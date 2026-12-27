-- Investment options of a super fund, held at a stated balance
-- (docs/specs/super-fund-options.md). The fund's cash ledger stays the truth;
-- these say which option each part of it belongs to.
--
-- Expand only; idempotent: safe to run multiple times.

CREATE TABLE IF NOT EXISTS super_fund_options (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fund_id UUID NOT NULL REFERENCES superannuation_funds(id) ON DELETE CASCADE,
    -- A SUPER_FUND security, held at a stated dollar amount.
    security_id UUID NOT NULL REFERENCES securities(id) ON DELETE CASCADE,
    -- Order of adding; the lowest is the first option.
    position INTEGER NOT NULL,
    -- 'shared': a share of the fund's cash ledger. 'value': a one-unit
    -- holding of a units fund whose price is the stated amount.
    kind VARCHAR(10) NOT NULL DEFAULT 'shared',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_super_fund_options_security UNIQUE (security_id),
    CONSTRAINT uq_super_fund_options_position UNIQUE (fund_id, position),
    CONSTRAINT chk_super_fund_options_kind CHECK (kind IN ('shared', 'value'))
);

CREATE INDEX IF NOT EXISTS idx_super_fund_options_user ON super_fund_options(user_id);

-- How new money is shared between a fund's options from a date on; the
-- percents of one date add up to 100.
CREATE TABLE IF NOT EXISTS super_option_splits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fund_id UUID NOT NULL REFERENCES superannuation_funds(id) ON DELETE CASCADE,
    effective_date DATE NOT NULL,
    option_id UUID NOT NULL REFERENCES super_fund_options(id) ON DELETE CASCADE,
    percent NUMERIC(5, 2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_super_option_splits UNIQUE (fund_id, effective_date, option_id),
    CONSTRAINT chk_super_option_splits_percent CHECK (percent > 0 AND percent <= 100)
);

CREATE INDEX IF NOT EXISTS idx_super_option_splits_user ON super_option_splits(user_id);
CREATE INDEX IF NOT EXISTS idx_super_option_splits_option ON super_option_splits(option_id);

-- A ledger row given to one option: a pick, or a statement's earnings.
CREATE TABLE IF NOT EXISTS super_option_rows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    option_id UUID NOT NULL REFERENCES super_fund_options(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_super_option_rows_transaction UNIQUE (transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_super_option_rows_user ON super_option_rows(user_id);
CREATE INDEX IF NOT EXISTS idx_super_option_rows_option ON super_option_rows(option_id);

-- Money moved from one option to another; not a contribution or earnings.
CREATE TABLE IF NOT EXISTS super_option_switches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fund_id UUID NOT NULL REFERENCES superannuation_funds(id) ON DELETE CASCADE,
    switch_date DATE NOT NULL,
    -- Order within a day.
    sequence INTEGER NOT NULL,
    from_option_id UUID NOT NULL REFERENCES super_fund_options(id) ON DELETE CASCADE,
    to_option_id UUID NOT NULL REFERENCES super_fund_options(id) ON DELETE CASCADE,
    amount NUMERIC(24, 8) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_super_option_switches_order UNIQUE (fund_id, switch_date, sequence),
    CONSTRAINT chk_super_option_switches CHECK (amount > 0)
);

CREATE INDEX IF NOT EXISTS idx_super_option_switches_user ON super_option_switches(user_id);
CREATE INDEX IF NOT EXISTS idx_super_option_switches_from ON super_option_switches(from_option_id);
CREATE INDEX IF NOT EXISTS idx_super_option_switches_to ON super_option_switches(to_option_id);

ALTER TABLE super_fund_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS super_fund_options_isolation ON super_fund_options;
CREATE POLICY super_fund_options_isolation ON super_fund_options
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE super_option_rows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS super_option_rows_isolation ON super_option_rows;
CREATE POLICY super_option_rows_isolation ON super_option_rows
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE super_option_splits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS super_option_splits_isolation ON super_option_splits;
CREATE POLICY super_option_splits_isolation ON super_option_splits
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));

ALTER TABLE super_option_switches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS super_option_switches_isolation ON super_option_switches;
CREATE POLICY super_option_switches_isolation ON super_option_switches
    USING (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()))
    WITH CHECK (user_id = (SELECT app_current_user_id()) OR (SELECT app_bypass_rls()));
