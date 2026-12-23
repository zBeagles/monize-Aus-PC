# AMIT cost base adjustment

Status: approved 2026-12-20 (the adjustment shows as a transaction in the holding). Follows `docs/specs/investment-tax-statements.md` section 5. Written per `docs/financial-calculation-contract.md` section 9.

## 1. Purpose

An attribution managed investment trust (AMIT, most ETFs and managed funds) tells each member once a year, on the AMMA statement, how far the cash it paid differed from the income it attributed. When the cash was more than the attributed income (the "excess"), the member's cost base falls by the difference. When it was less (the "shortfall"), the cost base rises. The member does not choose this: the trust works it out and the ATO expects the cost base to move by it at the end of the income year.

Until now `investment_tax_statements.amit_cost_base_increase` and `amit_cost_base_decrease` were stored and shown but moved nothing. This spec applies them to the holding's cost base, and so to every later unrealised and realised gain.

## 2. The model

A statement with a non-zero net amount owns one investment transaction:

| Field | Value |
| --- | --- |
| `action` | `COST_BASE_ADJUSTMENT`, a new value of `investment_action` and a base action of its own |
| `account_id`, `security_id` | the statement's |
| `transaction_date` | the last day of the statement's financial year (`backend/src/common/financial-year.util.ts`) |
| `quantity`, `price`, `commission` | null, null, 0 |
| `total_amount` | `roundMoney(increase - decrease)`, signed: positive raises the cost base, negative lowers it; in the security's currency |
| `exchange_rate` | 1: the account and security share a currency (section 5) |
| `status` | `CLEARED` |
| `description` | "AMIT cost base adjustment FY<year>" |

The link is `investment_tax_statements.adjustment_transaction_id` (FK `ON DELETE SET NULL`).

## 3. Invariants

- **CBA-1 One owner.** The row is written only by the statement. Saving the statement creates, updates or deletes the row in the same `withScopedDb` transaction. A net of zero deletes it. Deleting the statement deletes it.
- **CBA-2 Not editable elsewhere.** The investment transaction form does not offer the action. Updating or deleting such a row through the investment transaction routes (single, bulk, AI action, MCP) is refused with a message that points to the statement page. The refusal is checked inside the write's transaction, before anything is written.
- **CBA-3 No cash, no shares.** No linked cash row (`computeInvestmentCashImpact` is zero). `applyActionToQuantity` leaves the quantity unchanged. It is not income (`incomeKind` is null). `investedFlowKind` is none, so a period result does not count it as a deposit or withdrawal.
- **CBA-4 Decrease.** A negative amount comes off the basis through `applyReturnOfCapital`: never below zero, and what the basis cannot absorb is a capital gain realised on that date (CGT event E10).
- **CBA-5 Increase.** A positive amount is added to the basis of the units held on that date. When none are held, it is left out and the row is marked as not applied (no units to carry it).
- **CBA-6 Every replay.** Holdings, the cost-basis lots, the realised-gain report, the capital-gains-by-period replay and the investment report data fold the row through one helper, `applyCostBaseAdjustment` in `investment-replay.util.ts`, so no two surfaces disagree.
- **CBA-7 Tax Summary unchanged.** The adjustment is not income. The statement figures already in the Tax Summary are unaffected.

## 4. Numerical examples

| Before (30 June) | Statement | Basis after | Realised gain |
| --- | --- | --- | --- |
| 100 units, basis 10,000.00 | decrease 37.50 | 9,962.50 | 0 |
| 100 units, basis 10,000.00 | increase 12.00 | 10,012.00 | 0 |
| 100 units, basis 10,000.00 | increase 12.00, decrease 37.50 | 9,974.50 | 0 |
| 10 units, basis 20.00 | decrease 30.00 | 0 | 10.00 |
| 0 units | increase 12.00 | none held | 0 (not applied) |

Selling the first position for 11,000.00 in August realises 1,037.50, not 1,000.00.

## 5. Missing data

- Account and security in different currencies: a statement with a non-zero AMIT net is refused before anything is written, and the message names the security and both currencies. AMIT statements come from Australian trusts whose units trade in the same currency as the account that holds them, so no rate is guessed. The statement's other figures are still accepted with the AMIT figures at zero.
- A statement with no AMIT figures (a company dividend statement) owns no row.

## 6. Interaction with return of capital

A tax-deferred amount that the member already recorded as a `RETURN_OF_CAPITAL` during the year is part of what the AMMA statement nets into its excess. Recording both double-counts the decrease. The statement page warns when the holding has a return of capital dated in the same financial year.

## 7. Tests

Unit: the helper (each example row), every replay with one adjustment row, statement save creating, updating and deleting the row (including net zero and a currency gap refused before write), the register refusals on each entry point, backup round trip of the link. Integration: the RLS seeder and the restore coverage for the new column.

## 8. Cost base on the security page

The security page (not bond programs) shows a "Tax statements and AMIT cost base" card from `GET /investment-tax-statements/securities/:securityId/cost-base`:

- **CBA-8 Effect.** Per account, the effect is the current cost base with the adjustment rows less the cost base without them, both from the holdings fold (`costBaseAdjustmentEffects`), so a sale after an adjustment has already relieved its share. "Cost base before AMIT" is the current cost base less the effect.
- **CBA-9 If sold.** Value today, cost base now and the gain are the accounts table's own figures, at average cost, before any CGT discount (parcels are not tracked).
- Every statement for the security is listed by financial year with its increase, decrease and net.

Example: basis 10,000.00, decrease 37.50 gives cost base now 9,962.50; at a value of 11,000.00 the gain if sold is 1,037.50.
