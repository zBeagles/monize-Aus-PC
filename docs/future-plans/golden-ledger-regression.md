# Golden ledger regression harness

Design for a fixed set of made-up Australian accounts and transactions, the "golden ledger", with a committed answer sheet of the figures it must produce, checked on every pull request. A change that quietly alters a balance, a loan interest figure, a super cap, a tax-year total or a chart value fails CI and names the figure and both numbers. The task list is [`golden-ledger-regression-tasks.md`](./golden-ledger-regression-tasks.md).

Status: **proposed** (2026-12-19), written for Beagle. Nothing here is built. It supersedes the narrower scope of the Money import regression spec (`backend/src/import/mny/mny-regression.spec.ts`), which stays as the import-step layer.

## 1. Goal

- One dummy household held as data: accounts of every kind this fork supports, with transactions that exercise the rules that have broken before.
- One answer sheet of expected figures for that data, each with a short written derivation a person can re-check by hand.
- Two checks against it, both in the existing CI jobs:
  - **Figures check** (backend): load the ledger through the real services and compare what every table and chart endpoint returns with the answer sheet.
  - **Screen check** (Playwright): load the same ledger through the API, then confirm the figure on screen, and enter a new value in a form and confirm the figures that depend on it move by the expected amount.
- It proves a change did not move a number. It does not prove the number is right unless the answer sheet is right, so the answer sheet is derived independently (section 4).

## 2. The golden ledger

A fixed "as of" date and fixed dates throughout, so no figure depends on today's date. Suggested contents (each row carries the rule it guards):

| Item | Guards |
|---|---|
| AUD everyday account, savings account | balances, running balance, register order |
| Home loan with two offset accounts (INV-LOAN-012) | interest priced net of offsets, shortened term |
| Credit card with a refund and a VOID row | VOID moves no balance (INV-TRANSFER-001) |
| Split transaction across three categories | split sums, net category spending |
| Transfers between own accounts | both legs, not counted as spending |
| ASX shares: buy, sell, franked dividend, reinvestment, split | cost basis, share counts, franking credits |
| Superannuation fund with employer and personal contributions | per-person caps and categories |
| USD account with a stored rate | FX conversion, a total names its currency (INV-FX-001, INV-FX-002) |
| Scheduled bills, one with an override | the occurrence, not the snapshot (INV-OCCURRENCE-003) |
| Franking credits and AMIT entered once a year per holding (target) | grossed-up income, tax offset and cost base adjustment; fails until the feature is built |
| Dates either side of 30 June | financial-year totals |
| Payee, category and tag set | reports and filters |

Held as plain data (JSON) in one place, so the backend check, the screen check and a later Money import file all read the same definition.

## 3. What is checked

**Tables and totals.** Account list balances and subtotals, the register, net worth, loan schedule and interest, investment holdings and gain, category and payee spending, income against expenses, tax-year summary, super caps.

**Charts.** A chart is checked through the numbers behind it: the backend check compares the series the endpoint returns; the screen check reads each chart's accessible values (labels, tooltips or a data table) wherever the chart exposes them. Task G0 confirms which charts expose values, so the plan does not promise pixel checks.

**FIRE planner.** The FIRE engine (`backend/src/fire`) is a pure calculation over saved scenario inputs, so it is checked with fixed scenarios and a written answer for each, in the same answer sheet. A scenario is the golden household's people, starting balances, spending, super and dated changes. The sheet records, per scenario and per year: the FIRE year, the super balance at preservation age, income tax, investment tax (net of franking credits), Medicare levy surcharge, Division 293, concessional and non-concessional super splits, and the year funds run out if any. The first scenario is Beagle's spreadsheet worked example (super at preservation 427,994; FIRE year 2034, one year after the spreadsheet because it still pays super in the FIRE year; the derivation says so). Further scenarios cover a couple, a surcharge case and an unfunded case. The screen check opens `/fire`, loads a saved scenario and confirms the headline figures and one year's workings detail; entering a changed input (a new spending change, a different retirement age) must move those figures by the sheet's stated amounts.

**Entering a value.** A scenario list of the form "enter X in this field, expect these figures to change by Y": a new deposit, a bill override, an extra offset balance, a backdated trade across 30 June. Each scenario states the exact figures before and after.

## 4. Where the expected numbers come from

- Each figure in the answer sheet has a derivation (the sum or formula written out in a note beside it), written from the rules in `docs/financial-semantics.md` and the specs, not copied from the app's output.
- The first run compares the app with the sheet; every disagreement is settled by a person (Beagle for tax and super rules): either the app has a bug, or the sheet is wrong. Only then is the sheet frozen.
- A changed figure in a later pull request is a change to the answer sheet in the same commit, with the derivation updated, never a regenerated file. A guard test fails if the sheet changes without a derivation line changing.

## 5. How it fits CI

No new job and no change under `.github/`.

- The figures check lives in `backend/test/integration/` and is picked up by the existing `backend-integration-tests` job (four shards, real PostgreSQL).
- The screen check lives in `e2e/tests/` and is picked up by the existing `e2e-tests` shards. It seeds through the API (`e2e/helpers/factories.ts`), as every spec there does.
- Failures name the account, report or chart, the expected figure and the actual one.
- Cost: the figures check adds seconds to integration; the screen check a few minutes across the shards. Both stay under the existing job timeouts (to be measured in G3 and G5).

## 6. Assumptions and open questions

- **Assumption:** the endpoints behind each table and chart return the figures the screen shows; where the screen computes in the browser (some loan and FIRE figures), the screen check is the only layer that covers it.
- **Open:** which charts expose their values to Playwright (G0). Default if one does not: check its endpoint only.
- **Open:** whether the Money import file (`au-regression.mny`, still to be built in Money) should be the same ledger. Default: yes, as the optional final task, so one answer sheet covers import and in-app entry.
- **Known gap (Beagle, 2026-12-19):** Australian lenders accrue loan interest daily. The app prices it once per installment (annual rate / 12, offsets at the installment date). The golden ledger holds the daily figures as the target, so its loan check fails until the app is changed; that change is a separate proposal with its own spec and is not part of this plan. Until then the loan check is marked as an expected failure and listed as an open item, never loosened to match the app.
- **Known gap (Beagle, 2026-12-19):** the app has no franking-credit field. The ledger holds the intended figures (slice 9) as a target; the feature is built in its own thread and PR, and its spec may refine the rules. Until it lands this check is an expected failure, as for daily accrual.
- **Decided (Beagle, 2026-12-19):** FIRE planner calculations are in scope, not deferred. Age Pension is not modelled by the planner, so it is not checked.

## 7. Invariants touched

None change. The harness reads INV-LOAN-012, INV-FX-001, INV-FX-002, INV-OCCURRENCE-003 and INV-TRANSFER-001; a new invariant ID for "golden figures are frozen" is proposed in G6.

## 8. G0 findings: where each figure comes from (2026-12-19)

Read from the controllers and chart components; not yet run against a live stack.

| Figure | Backend source | Screen check |
|---|---|---|
| Account balances, subtotals | `GET /accounts`, `/accounts/summary`, `/accounts/balances-as-of` | read the Accounts table |
| Net worth over time | `GET /net-worth/monthly` | chart: endpoint, plus the chart's table view where it has one |
| Investment value and results | `GET /net-worth/investments-*` | holdings table |
| Spending by category or payee, income vs expenses, cash flow, tax summary | `GET /built-in-reports/*` | the report's "table" toggle (`ReportChart`), which exposes every value |
| Loan figures | `POST /accounts/loan-preview`, `/accounts/mortgage-preview`; part of the schedule is computed in the browser | screen check is the only layer for the browser part |
| Super | `GET /superannuation/summary`, `/funds` | the super page |
| FIRE | `POST /fire/projection` over `backend/src/fire` | the `/fire` workings table; the chart is a recharts `role="img"` with an aria-label only, so no values |

Result: most charts are recharts SVG with no readable values, but every built-in report offers a table view with the same numbers. So the screen check reads the table view, and a chart is checked through its endpoint. This is the default recorded in section 6; no chart is checked by pixels.
