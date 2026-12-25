# Golden ledger regression harness: task list

> Companion to [`golden-ledger-regression.md`](./golden-ledger-regression.md) (the design). One task per agent session, one commit per task. Do them in dependency order. Touching a file outside a task's list is a scope violation: stop and leave a note.

## How to use this list

- Read `AGENTS.md`, `backend/CLAUDE.md`, `e2e/CLAUDE.md` and `docs/testing-contract.md` first. Re-locate code by symbol, never by line.
- Definition of done for every task: lint, type-check, the task's specs, the guards; new files staged before guards run; English only, no emojis.
- Every task is **test-only or docs-only**: deploy impact none.

## Task graph

| ID | Task | Depends on | Status |
|----|------|-----------|--------|
| G0 | Spike: for each table and chart, record where its figures come from (endpoint or browser) and whether Playwright can read them | -- | [x] |
| G1 | Ledger definition as data, plus the answer sheet with a derivation per figure; Beagle reviews tax, super and loan rules | G0 | [ ] slices 1 (banking), 2 (loan with offsets, daily accrual target) 3 (super, two people) 4 (FIRE, the spreadsheet's Option 1, partly) 4b (FIRE, a made-up couple, to the FIRE year), 5 (ASX trades), 6 (USD and stored rates), 7 (a bill with an override) 8 (Tax Summary, per person) and 9 (franking credits, a target) drafted; rest pending |
| G2 | Loader: create the ledger through the real services, used by the backend check | G1 | [x] `backend/test/helpers/golden-ledger-loader.ts` (PRs 162 to 168) |
| G3 | Figures check in `backend/test/integration/`: compare every endpoint in the G0 list with the sheet | G2 | [~] banking, loan (daily accrual), super, Tax Summary, USD, bills, trades, franking and AMIT done; trades realised gain and market value, the USD net-worth line and the 31-day overdue carry are not yet asserted |
| G4 | Loader for E2E through `e2e/helpers/factories.ts` (new factories where missing) | G1 | [~] banking slice: `e2e/helpers/golden-ledger.ts`; the other slices are open |
| G5 | Screen check in `e2e/tests/`: tables and chart values, plus the enter-a-value scenarios | G4 | [~] banking slice: `e2e/tests/golden-ledger-banking.spec.ts` (Accounts page, Spending by Category and Income vs Expenses over all time, both scenarios entered in the transaction form); the other slices are open |
| G6 | Guard: the sheet cannot change without a derivation changing; docs and the invariant entry | G3, G5 | [x] checksum guard (`golden-ledger-derivations.guard.spec.ts`: each `expected*.json` has its SHA-256 in `DERIVATIONS.md`, so a figure cannot change without that file changing in the same diff) and INV-GOLDEN-001 in `docs/system-invariants.md` (partial: the guard cannot read the working) |
| G8 | FIRE scenarios and their answer sheet (worked example plus couple, surcharge and unfunded cases), checked against the `backend/src/fire` engine in the backend check | G1 | [~] done: the worked example and the couple under the spreadsheet's rules, the couple with a late second preservation age, the couple with super earnings taxed at 15%, the couple under every default rule for the two sums of the retirement test (the Age Pension inside the required sum, to the cent); open: the FIRE year under the default rules (the `lastsOk` run needs a year-by-year model), the retired years, the capital gains rules with realised gains, the surcharge and unfunded cases, the run-out year |
| G9 | FIRE screen check on `/fire`: headline figures, one workings year, and changed-input scenarios | G4, G8 | [x] couple under the old rules: headline, two workings years, a lower-spending input; the default rules, retired years and run-out year wait on G8 step 2 |
| G10 | A file to load into a live Monize: the golden household as a restorable backup, with a README listing the figures to expect | G2, G3, and every slice it covers | [x] `golden-ledger-backup.integration.spec.ts` writes it (set `GOLDEN_LEDGER_BACKUP_OUT`) and restores it into a fresh user; the file and README are in the project files. Also shipped in the installation: `frontend/public/regression/golden-ledger-backup.json.gz`, and a **Restore the golden ledger** link with a regression-testing tooltip in Backup & Restore |
| G7 | Optional: build the same ledger as `au-regression.mny` and check it against the same sheet (extends PR 102's harness) | G1 | [ ] |

## Task notes

**G0** Output is a table in this directory's plan, not code. Names each figure's source (for example account balances, net worth, loan schedule, category spending, tax summary, super caps) and marks each chart as readable or endpoint-only. Settles the open question in section 6.

**G1** Files: `backend/test/fixtures/golden-ledger/ledger.json`, `expected.json`, `DERIVATIONS.md` (new). Fixed dates only. The first compare against the app is done here by hand; each disagreement is raised with Beagle before the sheet is frozen.

**Help documentation.** Beagle asked (2026-12-19) that the daily-accrual assumptions be put into the help documentation. Done on `main` with the daily-accrual change: `website/docs/accounts.md`, section Interest Calculation, states 365-day accrual, that a payment lowers the balance from the day it is made and that interest is rounded once per repayment. Nothing left to do here.

**G2 and G3** The loader goes through `withScopedDb` services, never a repository injection or a bare query. The spec reads the whole sheet, so a figure with no check fails, and "no figures found" is a failure.

**G4 and G5** One fresh user per test, seeded through the API, asserted through the UI, and a reload before the final assertion (persistence). Scenarios are listed in G1's sheet as "enter X, expect Y".

**G6** Source-scanning guard per `docs/guard-tests.md`. Adds one sentence to the layer index and the full entry under `docs/`.

**G8** Pure-engine inputs, so no database is needed for the figures themselves; scenarios use the loader's household where they take Monize balances. Derivations come from `docs/specs/fire-projection.md`; each tax figure is worked by hand. Beagle reviews every figure before it is frozen.

**G9** Same conventions as G5. The page projects from the current calendar year, so this needs a scenario with relative years or a frozen clock (see slice 4 in `DERIVATIONS.md`). Reads the workings table by year and column; a renamed column is a failing test, so grep `e2e/` for accessible names when the FIRE page changes.

**G7** Needs a `.mny` file built in Microsoft Money by Beagle; the checker and README from PR 102 already exist.

**G10** Requested by Beagle (2026-12-22): a file that can be loaded into a real Monize to test the same household by hand. The format is Monize's own backup, which restores accounts, offsets, loans, schedules and holdings together; QIF or CSV would lose the offsets and the household members. It is produced by running the loader (G2) and then the app's own backup export, so it is never hand-written, and a restore test proves it loads. Its README lists the figures from the answer sheet, in screen order, so a person can tick them off. FIRE scenarios and franking statements are included only if the backup carries them; otherwise the README says how to enter them. Restoring replaces the data of the account it is loaded into, so the README says to use a fresh user.

## Order of value

G0 to G3 give a CI-enforced figures check on their own. G4 and G5 add the screen. G8 and G9 add the FIRE planner. G6 and G7 make it durable and cover import.
