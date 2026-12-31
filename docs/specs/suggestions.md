# Suggested Bills & Deposits and rules

Approved 2026-12-31. Code: `backend/src/suggestions/`, `frontend/src/components/suggestions/`.

## Invariants

- Works with no internet: only the database is read. No AI, lookup or exchange rate download (`backend/src/suggestions/offline.guard.spec.ts`).
- Nothing is created automatically. The only write is a dismissal.
- Amounts stay in their series' own currency; nothing is converted or totalled.
- A dismissal lasts three years: listed and actionable, and not suggested again, until `expires_at`.

## Detection

History: 24 months, excluding voided rows, investment cash and closed accounts.

| Bills & Deposits | Rule |
| --- | --- |
| Series | account, payee (record, else text without numbers), currency, direction |
| Minimum | 3 dates; 2 for yearly |
| Cadence | `classifyCadence` (`backend/src/common/cadence.util.ts`), median gap |
| Stopped | more than 1.5 cycles since the last one |
| Amount | latest; "varies" if any differs |
| Left out | transfers, anything an active schedule covers |

Rules need 3 matching rows and 90% agreement, and are not offered where an enabled rule already acts on such a row.

| Type | When | Offers |
| --- | --- | --- |
| category | payee text (no record), one category | rule: text starts with, set category |
| payee-category | payee record with no default category | the Payees page |
| transfer | rows in one account keep moving to one other account | rule: convert to transfer |

## Examples

- Payments on the 5th of September to December, today 10 December: monthly, next 5 January.
- The same, today 1 March: nothing (stopped).
- "Transfer to Savings" rows: no transfer rule (the app wrote that label).

## Missing data

A series with no payee record and no payee text is skipped. A series with mixed categories carries the most common one, or none.
