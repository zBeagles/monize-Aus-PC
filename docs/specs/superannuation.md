# Australian superannuation

Status: implemented (first cut). Code: `backend/src/superannuation/`, `frontend/src/app/superannuation/`, migration `database/migrations/20261206225249_superannuation.sql`.

## 1. What it is for

An Australian reader holds part of their wealth in one or more superannuation funds. Super is an investment account with three things an ordinary brokerage does not have:

- **Contribution caps.** Concessional (before-tax) contributions and non-concessional (after-tax) contributions are each capped per year; going over costs tax. The reader needs to see, during the year, how much room is left across all their funds.
- **Money the fund takes out.** Administration fees, insurance premiums and the 15% contributions tax are deducted inside the fund, never through the reader's bank.
- **Preservation.** The balance cannot be withdrawn until the member meets a condition of release.

## 2. What a fund is

A super fund is an existing investment account (the brokerage half of a cash/brokerage pair, or a standalone investment account) with a `superannuation_funds` row. It is not a new `account_type`: every holding, price, valuation, register and net-worth path already handles `INVESTMENT`, and a new type would have to be taught to each of them. The linked cash half of a pair belongs to the same fund; marking the cash half marks its brokerage (`resolveFundAccountId`).

The row carries `preservation_date`: the date the reader says the member meets a condition of release (usually preservation age, 60 for anyone born after 30 June 1964, plus retirement). Nullable: the app does not ask for a date of birth, and `null` reads as "not said", never as "accessible".

## 3. Settings (all owner-set)

`superannuation_settings`, one row per owner, holds:

| Field | Meaning | Default before the first save |
|---|---|---|
| `concessional_cap` | yearly concessional cap | 32,500 (2026-27) |
| `non_concessional_cap` | yearly non-concessional cap | 130,000 (2026-27) |
| `currency_code` | the caps' currency | the reader's default currency |
| `employer_category_id` | employer contributions (SG) | none |
| `salary_sacrifice_category_id` | salary sacrifice | none |
| `personal_concessional_category_id` | personal contributions claimed as a deduction | none |
| `non_concessional_category_id` | after-tax personal or spouse contributions | none |
| `fees_category_id` | fund fees | none |
| `insurance_category_id` | insurance premiums | none |
| `tax_category_id` | contributions tax and other tax the fund deducts | none |

The caps are defaults, not constants: the reader updates them when the law changes. One category cannot mark two roles (it would be counted twice). Deleting a category clears the role (`ON DELETE SET NULL`, policy `clear` in `CATEGORY_REFERENCES`); the ledger rows keep their category.

### 3a. Default categories

The default catalog holds two parents, "Superannuation (income)" and "Superannuation (expenses)". A child takes its parent's type, and the parents carry no tax flag, since a child inherits one from its ancestors. The contributions into the fund are income, tax excluded, like the employer's. Each subcategory carries its own flags:

| Subcategory | Parent | Type | Tax flag | Role |
|---|---|---|---|---|
| Super Contributions (SG) | income | income | excluded | employer |
| Government Co-contribution | income | income | excluded | none (a government payment, outside the caps and tax) |
| Super Contributions (Concessional) | income | income | excluded | personal concessional |
| Super Contributions (Non-concessional) | income | income | excluded | non-concessional |
| Super Contributions (Salary Sacrifice) | income | income | excluded | salary sacrifice |
| Super Investment Returns | income | income | excluded | none (the earnings category) |
| Contribution Tax | expenses | expense | excluded | contributions tax |
| Super Fees | expenses | expense | excluded | fees |
| Super Insurance | expenses | expense | excluded | insurance |

Before the first save of the settings, each role is the category of its name. A new book gets all of these from the catalog. A book that already had them has them moved under their parents by the migration `20261226120000`, which keeps each one's default key, so the catalog still recognises it. The migration `20261227090000` then moves Concessional and Salary Sacrifice from the expenses parent to the income parent. The two parents have different names because a name may not be used on both the income and the expense side of the catalog.

## 4. The year

A superannuation year runs 1 July to 30 June and is named by the year it ends in (2027 is 2026-27). This is fixed by law, so it does not follow any reporting-year preference: `superannuation-year.ts`.

## 5. The summary

For one year, per fund, over both halves of the fund, excluding VOID rows:

- each role's total is the signed sum of the rows carrying its category, a whole row or a category split line, netted within the role (a refund reduces it). A deduction is read as the cost it is (rows are negative, the total is positive).
- concessional = employer + salary sacrifice + personal concessional; non-concessional = the non-concessional role; deductions = fees + insurance + tax.
- **Uncategorised transfers in**: money transferred in from an account outside every fund, with no category. It may be a contribution whose kind the reader has not said, so it is reported with its count and never counted towards a cap. A transfer between the halves of a fund, or between two funds (a rollover), is not a contribution.

Across funds, each cap's `total` sums one person's funds (section 5a) in the caps' currency. A fund in another currency that holds a non-zero amount makes `total` and `remaining` `null`, with `knownSubtotal` holding what could be added and `excludedAccountIds` naming the funds left out (convert before summing; a subtotal is not a total). `remaining = cap - total` is negative once over.

### 5a. Per person

Caps apply to each individual, so the summary never adds two people's contributions against one cap (issue #119). A fund belongs to the household member who owns its account (`accounts.household_member_id`, `docs/specs/household-members.md`). `summary.people` holds one entry per member who owns at least one fund, in the members' display order, then one entry with `householdMemberId: null` for the funds no member owns (a fund naming a member that no longer exists counts as unassigned). Each entry carries its own `concessional` and `nonConcessional` cap usage over its own funds, computed as above; a foreign-currency fund withholds only its owner's total. With no owned fund there is a single unassigned entry, which is the whole household as before; with no fund at all that entry is empty (zero, not unknown). The same cap figures apply to every person: per-person caps (carry-forward) are not modelled.

The page shows a caps card per entry, headed by the person's name, and the unassigned entry as "Not assigned" with a prompt to choose an owner. Each fund can be given an owner on the page; that writes the account's owner, so both halves of a pair follow.

A transfer between two funds stays a rollover (not a contribution) even when the funds belong to different people; a contribution split to a spouse is recorded with a contribution category.

| Funds and owners | `people` |
|---|---|
| no members, or no fund owned | `[unassigned: every fund]` |
| A owns f1, B owns f2 | `[A: f1, B: f2]` |
| A owns f1, f2 unowned | `[A: f1, unassigned: f2]` |
| member C owns nothing | C is not listed |

Example: caps 32,500. Alex: employer 20,000 + salary sacrifice 14,000 over two funds = 34,000, 1,500 over. Sam: employer 18,000, 14,500 left. Added together the household would read 52,000 against 65,000, hiding Alex's excess, which is why the figures are never combined.

### Worked example (2026-27, caps 32,500 / 130,000, AUD)

| Row in the fund | Category | Amount |
|---|---|---|
| Employer deposit x 12 | Super: Employer | +1,500 each |
| Salary sacrifice x 12 | Super: Salary sacrifice | +500 each |
| Admin fee x 12 | Super: Fees | -10 each |
| Insurance x 12 | Super: Insurance | -40 each |
| Transfer from savings | none | +5,000 |

Concessional 24,000, remaining 8,500. Non-concessional 0, remaining 130,000. Deductions 600. Uncategorised transfers in: 1 row, 5,000 (the reader is prompted to categorise it).

## 5b. Funds with several investments

A fund can hold several investments (for example two pooled options and a direct share account). Each investment is one marked account. Rows that carry the same `fund_name` and whose accounts have the same owner are one fund; a row with no `fund_name` is a fund of its own. No separate fund table exists: the name is the grouping.

Each investment says how it is tracked (`tracking_method`):

- **units** (the default, and every row that existed before): the account holds securities with units and prices, and the existing portfolio performance is its return. The fund summary reports its value at the start and end of the year (5d), never earnings or a return.
- **balance**: the fund states only an amount. UniSuper and AustralianSuper apply returns as crediting rates to pooled options, so there is no unit to record. The investment is an investment account that has no investment transactions (a standalone account, or a pair whose securities half is empty). Its balance is its ledger. It is refused while either half has investment transactions.

A switch between two investments is a transfer between their accounts and is not a contribution.

### 5c. Statement balance

`POST /superannuation/funds/:accountId/balance` takes a `date` (not in the future) and the `balance` the fund states at the end of that day, for a balance-tracked investment. In one transaction, holding the account's balance lock, the server computes the ledger balance at the end of that date and writes one row for the difference (negative when the investment lost money) in the account's earnings category. No row is written when the difference is zero, so entering the same balance twice changes nothing. It is refused when a later earnings row exists, because an earlier entry would move the later stated balance. It is also refused when the ledger balance on that date is zero, so an account with no opening balance does not book its whole balance as earnings. The row is written without the owner's transaction rules. A statement that matches the ledger writes no row and leaves no record, so an older statement entered after it is not refused.

The earnings category is the account's `asset_category_id`. The first statement sets it to the category another of the reader's funds already uses, else to an income category named "Super Investment Returns", created if absent.

A contribution recorded late, dated before a statement already entered, raises the balance above the statement; entering that date's balance again writes the correcting row.

### 5d. Figures for a year

The table is for a balance-tracked investment. A unit-tracked one has only `opening` (end of 30 June before the year) and `closing` (end of the year, or today): its cash balance plus its holdings' market value, from `AccountBalancesReportService` as the Account Balances report measures it. Either is `null` when a holding has no price or a currency no rate, and the response says which (`valuation`). A price or rate struck on another day is flagged `approximate`.

| Figure | Meaning |
|---|---|
| `opening` | ledger balance at the end of 30 June before the year |
| `earnings` | signed sum of the year's rows in the earnings category; `null` when there is none. A split transaction is not read line by line: it counts as a flow |
| `closing` | ledger balance at the end of the year, or today for the current year |
| `lastStatementDate` | date of the newest earnings row in the year |
| `returnPercent` | estimate (modified Dietz) after fees: `(earnings + fees) / (opening + sum(flow x weight))`, `fees` being the (negative) rows in the owner's fees category up to `lastStatementDate`, flows being every other row from 1 July to `lastStatementDate`, `weight = (lastStatementDate - flow date) / days in that period`. `null` with no earnings row or a base of zero or less |

Example: opening 100,000; contribution 10,000 on 1 January; statement on 30 June 2027 of 118,500. Earnings 8,500. Days 365, weight 180/365. Base 104,931.51. Return 8.10%. With a 500 fee on 31 March and the same earnings, 8,000 / 104,931.51 = 7.62%.

A fund's `opening` and `closing` are totals only when every investment in it has that figure and they share one currency; otherwise `null`. `earnings` is `null` while any investment in it has none, so always for a fund holding a unit-tracked investment.

### 5e. What happens inside super is not household income or spending

A row on a marked account (either half) is left out of the income and spending reports and the Tax Summary, including investment income and charges and entered tax statements. Super is taxed inside the fund: none of it is the member's assessable income or deduction. It still counts in the account's balance, net worth, the caps and the FIRE planner. The mechanism is the shared exclusion `assetValueChangeExclusionSql` plus the same condition on investment postings (`excludeSuperFunds`) and tax statements.

The exclusion covers a fund with a saved row and one recognised by its Super Fund securities, open or closed.

- **Budgets** leave the same rows out of every actual, and out of the figures a budget is suggested from. A transfer from a bank account into a fund still counts on a transfer line: it is read on the leg outside the fund.
- **Custom reports** leave them out unless the report's account filter names the fund's account, as they do for an investment account's securities side.
- **A category's own page** still lists every row filed under it, as the register does. Otherwise a category used only inside super would open on an empty page.

- **The Capital Gains page** (`docs/specs/capital-gains-tax.md`) leaves out a fund's sales and distributions, saved or detected.

Not covered: the Gains, Dividends & Interest report still includes a fund's investments.

### 5f. A statement balance in the investment returns

An investment tracked by statement balance has no securities, so to the investment valuation its balance looked like idle cash, which INV-PORTRESULT-002 keeps out of every return. It is invested, so the invested measure (`docs/specs/portfolio-period-result.md` section 10) counts it. `statement-balance-accounts.util.ts` is the one place that says which accounts these are: tracked by `balance`, with no investment transaction that counts. An account that holds trades is valued from them and its cash stays cash.

| Ledger row on the account | What it is |
|---|---|
| In the earnings category (`asset_category_id`) | result |
| In the owner's fees category (`fees_category_id`) | result, a cost |
| Any other row above zero (contribution, transfer in) | capital in, on its day |
| Any other row below zero (contributions tax, insurance, withdrawal) | capital out, on its day |
| The opening balance | capital in, on the first recorded day |
| VOID | nothing |

- `IV(t)` includes the balance at the close of `t` from the first recorded day on. The opening balance has no date, so before that day the account counts as nothing, and an account with no recorded row is never counted. The total value of a day does not change: the balance moves from its cash part to its invested part.
- Fees lower the return (agreed with the owner, 2026-12-23): they are a cost of investing. Contributions tax follows the contributions and insurance buys cover, so both are capital out rather than a loss. Section 5d keeps the same rule, so the investment surfaces and the Superannuation page mean one thing by a return.
- **No statement in the window is unknown, not 0%.** Where everything held over the window is statement balances and none has an earnings row after the baseline, the P&L and the return are `null` with reason `noStatement`. Beside other holdings the fund stays in, earning nothing between its statements, and the response names each fund with its newest statement date (`statementFunds`); every surface prints those dates.
- The split by security has one row per fund: its account id, its name, `statementBalance` at the end, no shares and no closes. The value charts by security draw it as a band of its own, daily, monthly and intraday.
- The ACCOUNT-level measure (`valueChange`, `netExternalFlows`, `investmentResult`), read by the daily movement notification and the calendar, is unchanged: an earnings row still counts there as money from outside, so recording a year's statement does not announce that the portfolio moved that day.

**Example (AUD).** Opening balance 100,000. On 1 January a 10,000 contribution and 1,500 contributions tax. On 30 June a statement of 117,000, so 8,500 of earnings.

| Window | IV start | Capital | IV end | P&L | Return |
|---|---|---|---|---|---|
| 31 Dec to 30 Jun | 0 | 110,000 in, 1,500 out | 117,000 | 8,500 | 1 Jan: (108,500 + 1,500) / 110,000 = 1; 30 Jun: 117,000 / 108,500; 7.83% |
| 30 Jun to 30 Sep, no statement | 117,000 | 0 | 117,000 | `null` | `null`, `noStatement` |

**What it holds now.** The portfolio summary, the holdings list and the Portfolio Value breakdown count the balance as a holding, not as cash:

- Cost is the money put in less the money taken out: the balance less its earnings and fees to date. Gain is those earnings less fees, over that cost. In the example the cost is 108,500 and the gain 8,500, 7.83%. A percentage over a cost of zero or less is 0, as for any account.
- Net invested leaves the earnings out, so they are part of Total Gain.
- The allocation by security has a slice per fund, under its name. By tag it is untagged.
- An account keeps its balance in `cashBalance`, with `statementCapital` (its cost) beside it; `statementCapital` is `null` for every other account. A fund with nothing recorded is still cash.
- Today's rate converts a foreign fund's value and cost alike, so its gain carries no currency movement.

Left out: the look-through allocations (country, sector, asset class) and the target allocation do not split the balance, and a market index overlay is unaffected.

### 5g. The fund's own transaction form

Where an entry belongs to a super fund, the cash account's transaction dialog shows a form for what happens inside a fund in place of the ordinary one. The reader picks a type; the server picks the category and the sign, so a row always carries the category the caps, the deductions and the return read.

| Type | Stored as | Category |
|---|---|---|
| `employer`, `salarySacrifice`, `personalConcessional`, `nonConcessional` | money in | the role's |
| `earnings` (tracked by `balance` only) | money in | the account's earnings category (5c) |
| `tax`, `insurance`, `fees` | money out | the role's |
| `other` | as `direction` says | the reader's choice, or none |

- A negative amount reverses the type: a refunded fee, a loss for earnings.
- A role with no category in the settings gets one: an existing category of the default name (section 3a), else a new one with that table's type and tax flag, saved as the role's choice. Before the first save of the settings, the first entry saves them, so a later rename cannot change what marks the type. Until then the return (5d, 5f) takes the default category of the name as the fees category, as the settings do. A choice already made is never replaced, and one category still marks one role. The category is written before the row, so a row refused afterwards leaves an empty category the next entry uses.
- The owner's transaction rules are not run on these rows: the category is the type.
- Editing reads the type back from the category. A transfer, a split, a trade's cash row, an entry in a foreign currency and a reconciled row open the ordinary form, and the server refuses the first three. **Use the full form** opens it for anything else (a transfer from a bank account, a payee, tags, attachments).
- The form is on the Transactions page, the Investments page and an investment account's register, for a dialog opened on one fund. With several accounts in view no fund is assumed. A delegate, who cannot read the funds, gets the ordinary form.

## 6. API

`GET|PUT /superannuation/settings`, `GET /superannuation/funds`, `PUT|DELETE /superannuation/funds/:accountId`, `POST /superannuation/funds/:accountId/balance` (section 5c), `POST /superannuation/funds/:accountId/transactions` and `PUT .../transactions/:transactionId` (section 5g), `GET /superannuation/summary?financialYear=YYYY`. `PUT` also takes `fundName` and `trackingMethod`; either left out keeps its value. Owner-only (delegates are refused by the global guard's default). Every write's checks (account ownership and type, category ownership, currency) run inside the writing transaction; the unique indexes on `superannuation_settings.user_id` and `superannuation_funds.account_id` make each upsert one row.

## 7. Not in this cut

- Per-year cap history (a cap row per year, as payroll deduction periods do). Today one pair of caps applies to whichever year is viewed.
- The non-concessional bring-forward rule, which depends on total super balance. Carry-forward of unused concessional cap and Division 293 are in `docs/specs/super-carry-forward-and-division-293.md`.
- The transfer balance cap, pension phase, and an SG-rate check against salary (needs a salary source the app does not model).
- The Gains, Dividends & Interest report does not yet leave out super accounts (section 5e).
- Earnings and return for a unit-tracked investment on this page.
- Statement balances in the look-through and target allocation views (section 5f).
- Defined benefit interests (UniSuper Defined Benefit Division): a stated benefit can be entered as a balance, but its changes are not investment returns.
- Fees recorded as investment charge lines (`investment_transaction_charges`) rather than cash rows.
- Assistant and MCP tools for super.

## 8. Tests

Section 5f: `invested-period-result.util.spec.ts`, `portfolio.service.spec.ts` (intraday) and, over real SQL, `backend/test/integration/statement-balance-returns.integration.spec.ts`.

`superannuation-year.spec.ts` (year boundaries), `superannuation-summary.spec.ts` (the worked example, signs, VOID handled in SQL, foreign-currency fund, zero in a foreign fund, unconfigured roles, per-person grouping and section 5a's table), `superannuation.service.spec.ts` (refusals before any write, pair normalisation, defaults).
