# Investment tax statements (EOFY)

Status: approved by the owner 2026-12-19 ("Everything is EOFY", "Per holding per HIN"). Australian only.

## 1. What it is

At the end of a financial year a share registry or fund manager sends each holder a tax statement for each holding: an annual dividend statement for a listed company, an AMIT member annual (AMMA) statement for an ETF or managed fund. It says what the year's distributions were for tax: how much was franked, the franking credits, the capital gains, the foreign income and the AMIT cost base adjustment. The cash a person recorded during the year is not that: a June distribution is paid in July, a trust attributes income it never paid, and franking credits are never cash.

An **investment tax statement** records those figures once a year, for one security in one investment account (one HIN), for one financial year. The Tax Summary uses it instead of the cash distributions recorded for that holding in that year.

Before this, the app had no field for franking credits, and the default "Franking Credits" category was a deductible expense, so a credit recorded there lowered taxable income instead of adding to it (found by the golden ledger, `backend/test/fixtures/golden-ledger/DERIVATIONS.md` slice 5). Franking Credits is no longer a default category: migration `20261226130000_remove_franking_credits_category.sql` deletes an unused one and leaves a used one as an ordinary category.

## 2. The record

Table `investment_tax_statements`, one row per (`user_id`, `account_id`, `security_id`, `financial_year`), unique. `account_id` is the investment account that holds the security (the brokerage half of a pair); `financial_year` is named by the calendar year it ends in, on the owner's financial-year start month (`backend/src/common/financial-year.util.ts`). Amounts are `NUMERIC(24,8)`, never negative, in the account's currency (derived from the account, never sent).

| Column | Statement label (individual tax return) |
|---|---|
| `non_primary_production_income` | 13U Share of net income from trusts, less capital gains, foreign income and franked distributions |
| `franked_distributions` | 13C Franked distributions (for a company dividend: the franked amount) |
| `franking_credits` | 13Q Share of franking credits |
| `tfn_amounts_withheld` | 13R Share of credit for TFN amounts withheld |
| `net_capital_gain` | 18A Net capital gain |
| `total_capital_gains` | 18H Total current year capital gains |
| `assessable_foreign_income` | 20E Assessable foreign source income |
| `other_net_foreign_income` | 20M Other net foreign source income (part of 20E) |
| `foreign_income_tax_offset` | 20O Foreign income tax offset |
| `amit_cost_base_increase` | AMIT cost base net amount, shortfall |
| `amit_cost_base_decrease` | AMIT cost base net amount, excess |

A company's annual dividend statement fills 13C (franked amount), 13Q (credit) and puts the unfranked amount in 13U. The owner types the figures from the statement; the app does not work them out.

## 3. Tax Summary (invariants)

For the selected financial year and person:

- **TS-1 Replacement.** A holding with a statement for the year contributes the statement, not its recorded distributions: the income postings of investment transactions of that account and security dated in the year are left out of the category figures. Its fee and tax charge lines still count. A distribution recorded as a plain cash transaction (not an investment transaction) is not replaced.
- **TS-2 Assessable income.** A statement adds `13U + 13C + 13Q + 18A + 20E` to `totals.income`. Franking credits are income (the gross-up) and an offset.
- **TS-3 Offsets and credits.** `taxStatements.frankingCredits` (13Q) and `foreignIncomeTaxOffset` (20O) are tax offsets; `tfnAmountsWithheld` (13R) is a credit. The report shows each label's sum so the owner can copy them to the return.
- **TS-4 Owner.** A statement is its account owner's; a joint or unassigned account's is shared equally, as every other row (`docs/specs/household-members.md`).
- **TS-5 Tax excluded.** None: a statement is entered because its income is taxable. A super fund's holdings are not entered.
- **TS-6 Currency.** Converted on the year's last day like any row of that currency; a missing rate withholds `totals.income` and the statement totals (null), names the currency, and keeps the known subtotal.

Worked example (FY2026, reporting AUD). Recorded cash: VAS distributions 120.00 (Oct) + 70.00 (Jan) under "Dividends", salary 50,000.00. Statement for VAS on that HIN: 13U 40.00, 13C 150.00, 13Q 51.43, 18A 20.00, 18H 40.00, 20E 5.00, 20O 0.75. Income = 50,000.00 + 40.00 + 150.00 + 51.43 + 20.00 + 5.00 = **50,266.43** (the 190.00 cash is replaced). Offsets: franking 51.43, foreign 0.75.

`company_dividend` says which item of the return a statement's figures go to. A company's dividend statement uses 11S (`non_primary_production_income`, shown as unfranked dividends), 11T, 11U and 11V; a trust's uses 13U, 13C, 13Q and 13R. Omitted on a create, it is true when the security's type is `STOCK`. Rows from before the column (by migration, or a restored older backup) become company statements when the security is a stock, there are franking credits and there is no capital gain, foreign or AMIT figure. It changes labels only, never a total. The Tax Summary sends `trustFigures` and `companyFigures` beside `figures`.

Franking credit arithmetic, when a statement gives only the franked share: credit = franked amount x t / (1 - t), to the cent (30%: 120.00 fully franked -> 51.43; 70.00 half franked -> 15.00). The FIRE planner's `frankingCreditShare` (`backend/src/fire/fire-tax.ts`) uses the same formula on a projected year.

## 4. Missing data

No statement for a holding: its recorded cash distributions count as today (provisional until the statement arrives). A statement with every figure zero replaces the cash with nothing, which is what an all-zero statement says. A statement for a security the account never held is accepted (a statement can arrive for units sold in July).

## 5. Cost base

`amit_cost_base_increase` / `amit_cost_base_decrease` are applied to the holding's cost base on the last day of the year through a statement-owned `COST_BASE_ADJUSTMENT` investment transaction: `docs/specs/amit-cost-base-adjustment.md`.

## 6. Tests

Unit: statement validation (owner's account and security, non-negative, unique per year), Tax Summary TS-1..TS-6 with the worked example, per-person share, rate gap. Not covered: the AI assistant and MCP tools do not read statements yet.

## 7. Filling from a PDF

`POST /investment-tax-statements/read-pdf` (multipart `file`, 5 MiB, 40 pages) reads a PDF's text layer in the backend and returns figures for the form. It writes nothing, keeps no copy and calls no outside service; the owner checks the form and saves as usual.

- A figure is taken from a row carrying its return label (13U .. 20O) or an AMIT cost base excess / shortfall line, the one "$" or cents amount on that row (never a bare whole number).
- It never guesses: a negative amount, several amounts on a row, or two different amounts for one figure leaves it unset and names it as unclear.
- The form picks the security when exactly one security's name is a row of the text, or failing that its code is printed.
- 20F (New Zealand franking credits) has no field and is not read.
- The form's financial year is the reader's choice, else the PDF's, else the page's. The account and security pickers filter each other by `GET /investment-tax-statements/holding-pairs`: for the chosen year, the pairs holding units at its end or with a sale during it (units that only left by transfer or removal do not count). The server still accepts any pair.
- "year ended 30 June YYYY" is compared with the form's year and a difference is shown.
- A scan or image-only PDF is refused. Company dividend statements (item 11) are not read.
