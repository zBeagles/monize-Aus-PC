-- The default "Franking Credits" category was seeded as Tax deductible, so a
-- credit recorded in it lowered taxable income. A franking credit is assessable
-- income plus a tax offset, which the investment tax statement records
-- (docs/specs/investment-tax-statements.md). Leave the category out of the Tax
-- Summary instead, as a new user's catalog now does.
--
-- Only a top-level expense category still in its seeded state (deductible and
-- not excluded) is changed: a category whose flags the user altered is left as
-- it is. Idempotent: a second pass matches nothing.

UPDATE categories
   SET tax_deductible = false,
       tax_excluded = true
 WHERE parent_id IS NULL
   AND category_type = 'expense'
   AND lower(btrim(name)) = 'franking credits'
   AND tax_deductible
   AND NOT tax_excluded;
