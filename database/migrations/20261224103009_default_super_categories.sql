-- Give existing books the default super categories a new catalog now has
-- (docs/specs/superannuation.md section 3a). The category statements were
-- filed in is renamed, keeping its rows; the others are added where no category
-- of that name exists; and an unset role of saved super settings takes its one.
-- A user with no category of their own is left for "import default categories".
-- Idempotent: a second pass matches nothing.

UPDATE categories c
   SET name = 'Super Investment Returns', tax_excluded = true, tax_deductible = false
 WHERE c.category_type = 'income'
   AND c.name = 'Super investment earnings'
   AND NOT EXISTS (SELECT 1 FROM categories o
                    WHERE o.user_id = c.user_id
                      AND lower(btrim(o.name)) = 'super investment returns');

INSERT INTO categories (user_id, name, category_type, tax_excluded, tax_deductible)
SELECT u.user_id, v.name, v.category_type, v.tax_excluded, v.tax_deductible
  FROM (SELECT DISTINCT user_id FROM categories WHERE NOT is_system) u
 CROSS JOIN (VALUES
    ('Super Contributions (SG)', 'income', true, false),
    ('Super Contributions (Salary Sacrifice)', 'expense', false, true),
    ('Super Contributions (Concessional)', 'expense', false, true),
    ('Super Contributions (Non-concessional)', 'income', true, false),
    ('Contribution Tax', 'expense', true, false),
    ('Super Fees', 'expense', true, false),
    ('Super Insurance', 'expense', true, false),
    ('Super Investment Returns', 'income', true, false)
 ) AS v (name, category_type, tax_excluded, tax_deductible)
 WHERE NOT EXISTS (SELECT 1 FROM categories o
                    WHERE o.user_id = u.user_id
                      AND lower(btrim(o.name)) = lower(v.name));

UPDATE superannuation_settings s
   SET employer_category_id = c.id
  FROM categories c
 WHERE s.employer_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Super Contributions (SG)'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));

UPDATE superannuation_settings s
   SET salary_sacrifice_category_id = c.id
  FROM categories c
 WHERE s.salary_sacrifice_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Super Contributions (Salary Sacrifice)'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));

UPDATE superannuation_settings s
   SET personal_concessional_category_id = c.id
  FROM categories c
 WHERE s.personal_concessional_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Super Contributions (Concessional)'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));

UPDATE superannuation_settings s
   SET non_concessional_category_id = c.id
  FROM categories c
 WHERE s.non_concessional_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Super Contributions (Non-concessional)'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));

UPDATE superannuation_settings s
   SET tax_category_id = c.id
  FROM categories c
 WHERE s.tax_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Contribution Tax'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));

UPDATE superannuation_settings s
   SET fees_category_id = c.id
  FROM categories c
 WHERE s.fees_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Super Fees'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));

UPDATE superannuation_settings s
   SET insurance_category_id = c.id
  FROM categories c
 WHERE s.insurance_category_id IS NULL
   AND c.user_id = s.user_id AND c.parent_id IS NULL AND c.name = 'Super Insurance'
   AND NOT (c.id = ANY (array_remove(ARRAY[s.employer_category_id, s.salary_sacrifice_category_id, s.personal_concessional_category_id, s.non_concessional_category_id, s.fees_category_id, s.insurance_category_id, s.tax_category_id], NULL)));
