-- A payee's default category may be a Transfer category (issue 147): it fills
-- in on a transfer and is skipped on an ordinary row. So a payee default no
-- longer stops a category from becoming a Transfer one.
-- Idempotent: CREATE OR REPLACE, and the REVOKE repeats as a no-op.

CREATE OR REPLACE FUNCTION category_held_by_category_row(p_category_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM transactions
      WHERE category_id = p_category_id AND is_transfer IS NOT TRUE
    UNION ALL SELECT 1 FROM transaction_splits
      WHERE category_id = p_category_id AND transfer_account_id IS NULL
    UNION ALL SELECT 1 FROM scheduled_transactions
      WHERE category_id = p_category_id AND is_transfer IS NOT TRUE
    UNION ALL SELECT 1 FROM scheduled_transaction_splits
      WHERE category_id = p_category_id AND transfer_account_id IS NULL
    UNION ALL SELECT 1 FROM scheduled_transaction_overrides o
      JOIN scheduled_transactions s ON s.id = o.scheduled_transaction_id
      WHERE s.is_transfer IS NOT TRUE AND o.original_date >= s.next_due_date
        AND (o.category_id = p_category_id
             OR (jsonb_typeof(o.splits) = 'array' AND EXISTS (
                  SELECT 1 FROM jsonb_array_elements(o.splits) e
                   WHERE e->>'categoryId' = p_category_id::text
                     AND COALESCE(e->>'transferAccountId', '') = '')))
    UNION ALL SELECT 1 FROM accounts
      WHERE asset_category_id = p_category_id OR interest_category_id = p_category_id
    UNION ALL SELECT 1 FROM payroll_deduction_rules WHERE category_id = p_category_id
    UNION ALL SELECT 1 FROM loan_fees WHERE category_id = p_category_id
  );
$$;

REVOKE ALL ON FUNCTION category_held_by_category_row(uuid) FROM PUBLIC;
