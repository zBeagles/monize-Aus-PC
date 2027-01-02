# Tax bill estimate

Status: requested by the owner 2026-12-22. Australian residents only.

## 1. What it is

An estimate, per person and financial year, of the tax payable and of the bill or refund left after what has already been paid. It starts from the Tax Summary (`docs/specs/household-members.md`, `docs/specs/investment-tax-statements.md`) and adds the few facts the ledger cannot hold. Page: Taxes, Tax Estimate. It is owner-only and writes nothing but its own answers.

## 2. When there is no figure (invariants)

The estimate is withheld, with the reason and the repair, and never partly shown:

| Status | Condition |
|---|---|
| `unsupportedYear` | No rates in `backend/src/tax-estimate/au-tax-rates.ts` for the year (held: 1999-00 to 2026-27). |
| `financialYearNotJuly` | The financial year does not start in July. |
| `currencyNotAud` | The reporting currency is not AUD. |
| `choosePerson` | The household has members and none is chosen. Tax is per person. |
| `missingRates` | The Tax Summary could not convert a row or a statement; the currencies are named. |
| `notStarted` | The year has not begun. |

## 3. Answers the owner gives

Stored per year and person in `user_preferences.tax_estimate_inputs`, keyed `<year>:<member id or self>` with the year and person also held as values (a restore rewrites ids in values, not keys); the answers are written only by `PUT /tax-estimate/inputs`, and the `rates:<year>` keys only by `PUT` / `DELETE /tax-estimate/rates`, each as one atomic jsonb statement. A year with no answers is prefilled from the year before (the typed amounts reset to zero) and nothing is written until saved.

- Categories that hold tax withheld from pay. Their rows (and their children's) are tax already paid, not an expense or a deduction. They count even when the category is Tax excluded.
- Full-year amounts the ledger does not hold: other tax withheld, PAYG instalments, other assessable income, net capital gain from sales, other deductions, reportable super contributions, reportable fringe benefits, net investment loss.
- Private hospital cover, spouse and their income, dependent children, study loan and optionally its balance.
- Whether the person earns wages, and the full-year work-related deductions (blank means every recorded and typed deduction).

A withholding category that no longer exists is dropped from the answers. A withheld line whose category names no person belongs to the one person the income lines of the same pay split name.

## 4. Projection

For the year in progress, unless switched off: only ledger rows dated up to today are counted, and recorded category income, recorded deductions and recorded tax withheld are multiplied by (days in year / days elapsed, today included). Tax statement figures and typed amounts are already full-year and are not scaled. The page shows the factor's basis (days elapsed) and says that a lumpy receipt, such as a dividend or bonus, is scaled too. A finished year is never scaled.

The page lists the rows behind the recorded figures (`incomeTransactions` on the Tax Summary): each ledger row, split line or investment posting counted in income or deductible expenses, at the selected person's share, signed as its effect on taxable income and never scaled. Statements and typed amounts are not rows. A row with no rate is left out, as it is of the totals.

The tax already paid has its own list (`taxPaidTransactions`): each row in a withholding category, and each statement's TFN amounts withheld and franking credits, as positive unscaled amounts. Typed amounts are not rows.

## 5. Arithmetic

Each step is rounded to cents; taxable income is cut to whole dollars.

1. income = category income + statement assessable income + other income + net capital gain.
2. standard deduction top-up (2026-27 on, wage earners): `max(0, min(1000, category income + other income) - work-related)`.
3. taxable = max(0, floor(income - recorded deductions - other deductions - top-up)).
4. tax on taxable at the year's resident rates, or the owner's (2025-26: 16% from $18,200; 2026-27: 15%; then 30% from $45,000, 37% from $135,000, 45% from $190,000).
5. low income offset: $700 to $37,500, less 5c per dollar to $45,000, then $325 less 1.5c per dollar; no more than step 4.
6. Medicare levy: the lesser of 2% of taxable and 10% of the excess over $28,011 (the 2025-26 single threshold, used for 2026-27 until a later one is set).
7. surcharge, without hospital cover: the tier is picked by income for surcharge (taxable + fringe benefits + super + investment loss, plus the spouse's for a family; family thresholds rise $1,500 per child after the first) and charged on the person's taxable + fringe benefits. Nothing when the person's own surcharge income is at or under the levy threshold.
8. foreign income tax offset (statement 20O), no more than the tax, levy and surcharge left.
9. study loan repayment on taxable + fringe benefits + super + investment loss, by the year's marginal bands (10% of the whole above the top band), no more than the balance when given.
10. liability = 4 - 5 + 6 + 7 - 8 + 9.
11. paid = tax withheld (recorded and typed) + TFN amounts withheld (13R) + instalments + franking credits (13Q, refundable).
12. balance = liability - paid. Positive is a bill, negative a refund.

## 5a. Years and the owner's brackets

The year picker runs from the current year back to the year of the first ledger or investment transaction or tax statement, no earlier than FY2000. A year's brackets, levy rate and Medicare low-income threshold may be replaced (`PUT` / `DELETE /tax-estimate/rates`); they are stored beside the answers under `rates:<year>`, shared by every person.

Past years use their own: brackets (ATO, Tax rates for Australian residents); levy 1.5% to 2013-14 and 2% after; single levy thresholds (phase-in 20% to 2005-06, 10% after); low income offset and the 2018-19 to 2021-22 low and middle income offset; surcharge thresholds (flat 1% to 2011-12, tiered after); flood levy 2011-12; budget repair levy 2014-15 to 2016-17. Study loan repayments are not worked out before 2025-26, and the headline says the figure is before them. Excess franking credits are refunded from 2000-01 only; the surcharge counts reportable super and net investment losses from 2009-10. Saving brackets equal to the legislated ones stores nothing. Offsets and levy thresholds for years before 2025-26 are from secondary sources and were not each checked against the ATO.

## 6. Not modelled

Stated on the page: seniors offset, family Medicare levy reduction, other offsets, part-year residency, foreign income tax offset limit beyond step 8, and capital gains from share sales unless typed.

## 7. Worked example (2025-26, finished year, no scaling)

Salary $90,000 gross, tax withheld $20,000, deductions $2,000, a statement with franking credits $300 (assessable income $1,000), hospital cover, no study loan.

income 91,000; taxable 89,000; tax 4,288 + 30% x 44,000 = 17,488; low income offset 0; levy 1,780; liability 19,268; paid 20,300; balance -1,032 (refund).

## 8. Sources

ATO, read 2026-12-22: Tax rates for Australian residents; Low income tax offset; Medicare levy reduction for low-income earners; Medicare levy surcharge income, thresholds and rates; Study and training loan repayment thresholds and rates; Standard deduction for work-related expenses. The surcharge tiers for 2025-26 are $101,000 / $118,000 / $158,000 single and 2026-27 $105,000 / $123,000 / $164,000, family double.
