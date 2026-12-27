-- Super Contributions (Concessional) and Super Contributions (Salary Sacrifice)
-- are contributions into the fund, so they sit under Superannuation (income) as
-- Super Contributions (SG) does, tax excluded (docs/specs/superannuation.md
-- section 3a). Moves each one a book holds under the expenses parent, keeping
-- its default key and transactions. A category an investment charge line holds
-- stays an Expense category (category_type_held) and is left where it is.
-- Idempotent: a second run matches nothing.

INSERT INTO categories (user_id, name, category_type, tax_excluded, tax_deductible, default_key, is_hidden)
SELECT DISTINCT c.user_id, 'Superannuation (income)', 'income', false, false, 'superannuationIncome', false
  FROM categories c
 WHERE c.default_key IN ('superannuationExpenses.sub.superContributionsConcessional', 'superannuationExpenses.sub.superContributionsSalarySacrifice')
ON CONFLICT (user_id, default_key) WHERE default_key IS NOT NULL DO NOTHING;

UPDATE categories c
   SET parent_id = p.id,
       default_key = CASE c.default_key
           WHEN 'superannuationExpenses.sub.superContributionsConcessional' THEN 'superannuationIncome.sub.superContributionsConcessional'
           ELSE 'superannuationIncome.sub.superContributionsSalarySacrifice'
       END,
       tax_excluded = true,
       tax_deductible = false
  FROM categories p
 WHERE p.user_id = c.user_id
   AND p.default_key = 'superannuationIncome'
   AND p.parent_id IS NULL
   AND c.default_key IN ('superannuationExpenses.sub.superContributionsConcessional', 'superannuationExpenses.sub.superContributionsSalarySacrifice')
   AND NOT category_held_as_investment_charge(c.id);
