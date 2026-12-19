# Golden ledger derivations (slice 1: banking)

Status: DRAFT. Every figure below is worked by hand from `ledger.json`, in AUD, as of 2026-07-15. Nothing here was read from the app. Each disagreement found when the app is first compared is settled by Beagle before this file is frozen. Financial year (FY) runs 1 July to 30 June.

## Account balances

- Everyday: 5,000.00 opening + 4,000.00 (t1) - 150.00 (t2) - 1,200.00 (t3 transfer out) - 300.00 (t6 split, whole amount leaves the account) - 100.00 (t7) = **7,250.00**.
- Savings: 20,000.00 opening + 1,200.00 (t3 transfer in) = **21,200.00**.
- Credit Card: 0.00 opening - 80.00 (t4); t5 is VOID and moves no balance (INV-TRANSFER-001) = **-80.00**.
- Net worth: 7,250.00 + 21,200.00 - 80.00 = **28,370.00**.

## Spending by category

The transfer t3 is not spending. The split t6 counts per split line. VOID t5 is excluded.

- Groceries: 150.00 (t2) + 200.00 (t6 line) = **350.00**. Household: **60.00**. Pets: **40.00**. Dining: 80.00 (t4) = **80.00**. Fuel: **100.00**.
- FY2025-26 (to 30 June 2026): groceries 350.00, household 60.00, pets 40.00, dining 80.00 = 530.00 expenses. t6 on 2026-06-30 is inside this year.
- FY2026-27 (from 1 July 2026): fuel 100.00 (t7 on 2026-07-01, the first day).

## Income against expenses

- FY2025-26: income 4,000.00, expenses 530.00, net **3,470.00**.
- FY2026-27: income 0.00, expenses 100.00, net **-100.00**.

## Scenarios (enter a value, expect a change)

1. Enter 250.00 Groceries on Everyday dated 2026-07-10: Everyday 7,250.00 - 250.00 = **7,000.00**; net worth **28,120.00**; FY2026-27 groceries **250.00**, fuel 100.00.
2. Mark t4 VOID: the card moves from -80.00 to **0.00** (a VOID row moves no balance); net worth 28,370.00 + 80.00 = **28,450.00**; dining **0.00**.

## Not yet derived

Home loan with offsets, ASX trades, super, USD, scheduled bills, tax-year summary and FIRE scenarios. Each needs its rules read from `docs/financial-semantics.md`, `docs/specs/loan-offset-accounts.md`, `docs/specs/fire-projection.md` and the super spec, and Beagle's review, before a figure is written.
