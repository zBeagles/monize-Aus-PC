-- "Franking Credits" is no longer a category: a franking credit is recorded on
-- the investment tax statement (docs/specs/investment-tax-statements.md).
--
-- The top-level category of that name, or marked as that default, is deleted
-- when nothing uses it. One that is used is kept, with its history, and stops
-- being a default, so its owner can delete it. Idempotent: a second pass finds
-- only the kept ones, which it leaves as they are.

WITH candidates AS (
    SELECT c.id
      FROM categories c
     WHERE c.default_key = 'frankingCredits'
        OR (c.parent_id IS NULL
            AND NOT c.is_system
            AND lower(btrim(c.name)) = 'franking credits')
),
used AS (
    SELECT ref.id
      FROM candidates ref
     WHERE EXISTS (SELECT 1 FROM categories x WHERE x.parent_id = ref.id)
        OR EXISTS (SELECT 1 FROM accounts x WHERE ref.id IN
               (x.asset_category_id, x.interest_category_id, x.overpayment_category_id, x.principal_category_id))
        OR EXISTS (SELECT 1 FROM payees x WHERE x.default_category_id = ref.id)
        OR EXISTS (SELECT 1 FROM transactions x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM transaction_splits x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM scheduled_transactions x WHERE ref.id IN (x.category_id, x.investment_income_category_id))
        OR EXISTS (SELECT 1 FROM scheduled_transaction_splits x WHERE ref.id IN (x.category_id, x.investment_income_category_id))
        OR EXISTS (SELECT 1 FROM scheduled_investment_charges x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM scheduled_transaction_overrides x
                    WHERE x.category_id = ref.id OR position(ref.id::text IN x.splits::text) > 0)
        OR EXISTS (SELECT 1 FROM investment_transactions x WHERE x.income_category_id = ref.id)
        OR EXISTS (SELECT 1 FROM investment_transaction_charges x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM budget_categories x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM budget_period_categories x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM payroll_deduction_rules x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM loan_fees x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM superannuation_settings x WHERE ref.id IN
               (x.employer_category_id, x.fees_category_id, x.insurance_category_id, x.non_concessional_category_id,
                x.personal_concessional_category_id, x.salary_sacrifice_category_id, x.tax_category_id))
        OR EXISTS (SELECT 1 FROM shared_postings x WHERE x.category_id = ref.id)
        OR EXISTS (SELECT 1 FROM custom_reports x WHERE position(ref.id::text IN x.filters::text) > 0)
        OR EXISTS (SELECT 1 FROM transaction_rules x
                    WHERE position(ref.id::text IN lower(x.condition::text || x.actions::text)) > 0)
        OR EXISTS (SELECT 1 FROM email_receipt_parsers x WHERE position(ref.id::text IN lower(x.definition::text)) > 0)
        OR EXISTS (SELECT 1 FROM ai_review_requests x WHERE position(ref.id::text IN lower(x.proposal::text)) > 0)
),
released AS (
    -- Only a default may be hidden, so a released one is shown again.
    UPDATE categories
       SET default_key = NULL, is_hidden = false
     WHERE id IN (SELECT id FROM used)
       AND default_key = 'frankingCredits'
)
DELETE FROM categories
 WHERE id IN (SELECT id FROM candidates)
   AND id NOT IN (SELECT id FROM used);
