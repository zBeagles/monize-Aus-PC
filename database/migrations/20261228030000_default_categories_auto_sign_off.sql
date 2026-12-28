-- Turn Automatic sign off on the default insurance, groceries, car registration,
-- electricity, clothing, healthcare and tax categories of existing books. A
-- category whose setting someone has chosen (auto_sign not NULL) is left alone.
-- The keys under insurance.sub.* are old places the next start moves.
UPDATE categories
SET auto_sign = FALSE
WHERE auto_sign IS NULL
  AND default_key IN (
    'automobile.sub.insurance',
    'automobile.sub.registration',
    'bills.sub.electricity',
    'clothing',
    'food.sub.groceries',
    'healthcare',
    'insurance',
    'insurance.sub.automobile',
    'insurance.sub.disability',
    'insurance.sub.health',
    'investmentPropertyExpenses.sub.insurance',
    'superannuationExpenses.sub.superInsurance',
    'taxes'
  );
