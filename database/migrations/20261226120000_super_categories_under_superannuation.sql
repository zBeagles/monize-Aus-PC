-- The default super categories sit under two parents, Superannuation (income)
-- and Superannuation (expenses) (docs/specs/superannuation.md section 3a). A child
-- takes its parent's type, so one parent cannot hold both kinds. A category
-- keeps its default key, so the catalog keeps recognising it: the key is
-- renamed to the subcategory key it now has. Its own tax flags stay, since
-- the parents carry none.
-- Only categories the defaults marked are moved; a category the person made is
-- left where it is. Idempotent: a second run matches nothing.

INSERT INTO categories (user_id, name, category_type, tax_excluded, tax_deductible, default_key, is_hidden)
SELECT DISTINCT c.user_id, 'Superannuation (income)', 'income', false, false, 'superannuationIncome', false
  FROM categories c
 WHERE c.default_key IN ('superContributionsSg', 'superContributionsNonConcessional', 'superInvestmentReturns')
   AND c.parent_id IS NULL
ON CONFLICT (user_id, default_key) WHERE default_key IS NOT NULL DO NOTHING;

INSERT INTO categories (user_id, name, category_type, tax_excluded, tax_deductible, default_key, is_hidden)
SELECT DISTINCT c.user_id, 'Superannuation (expenses)', 'expense', false, false, 'superannuationExpenses', false
  FROM categories c
 WHERE c.default_key IN ('superContributionsSalarySacrifice', 'superContributionsConcessional', 'contributionTax', 'superFees', 'superInsurance')
   AND c.parent_id IS NULL
ON CONFLICT (user_id, default_key) WHERE default_key IS NOT NULL DO NOTHING;

WITH moves (old_key, new_key, parent_key) AS (
    VALUES
        ('superContributionsSg', 'superannuationIncome.sub.superContributionsSg', 'superannuationIncome'),
        ('superContributionsNonConcessional', 'superannuationIncome.sub.superContributionsNonConcessional', 'superannuationIncome'),
        ('superInvestmentReturns', 'superannuationIncome.sub.superInvestmentReturns', 'superannuationIncome'),
        ('superContributionsSalarySacrifice', 'superannuationExpenses.sub.superContributionsSalarySacrifice', 'superannuationExpenses'),
        ('superContributionsConcessional', 'superannuationExpenses.sub.superContributionsConcessional', 'superannuationExpenses'),
        ('contributionTax', 'superannuationExpenses.sub.contributionTax', 'superannuationExpenses'),
        ('superFees', 'superannuationExpenses.sub.superFees', 'superannuationExpenses'),
        ('superInsurance', 'superannuationExpenses.sub.superInsurance', 'superannuationExpenses')
)
UPDATE categories c
   SET parent_id = p.id,
       default_key = m.new_key
  FROM moves m
  JOIN categories p
    ON p.default_key = m.parent_key
 WHERE c.default_key = m.old_key
   AND c.parent_id IS NULL
   AND p.user_id = c.user_id;
