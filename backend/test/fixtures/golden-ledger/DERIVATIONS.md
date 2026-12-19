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

# Slice 2: home loan with offset accounts

Status: DRAFT, same rules as slice 1. Files: `ledger-loan.json`, `expected-loan.json`. Source rules: `docs/specs/loan-offset-accounts.md` sections 3 and 4 (INV-LOAN-012), the periodic rate from `getPeriodicRate`, and `interestBearingDebt`.

## Rules used

- Periodic rate (monthly) = annual rate / 100 / 12 = 6.00 / 100 / 12 = **0.005**. Nominal, not compounded to the period (`calculateStandardPeriodicRate`).
- Offset balance on a date = sum over linked accounts of max(0, balance). An overdrawn account offsets nothing.
- Interest = max(0, debt - offset) x periodic rate. Principal = payment - interest. The payment is fixed at 2,500.00 (the configured repayment); only the term shortens.

## Offset balance

Offset A 30,000.00 + Offset B 10,000.00 + Offset C max(0, -500.00) = 0.00 = **40,000.00**, constant over both installments (no deposits or withdrawals are entered).

## Installments

1. 2026-06-15: debt 400,000.00. Interest (400,000.00 - 40,000.00) x 0.005 = **1,800.00**. Principal 2,500.00 - 1,800.00 = **700.00**. Debt after **399,300.00**.
2. 2026-07-15: debt 399,300.00. Interest (399,300.00 - 40,000.00) x 0.005 = 359,300.00 x 0.005 = **1,796.50**. Principal **703.50**. Debt after **398,596.50**.

## Same loan with no offsets (for interest saved)

1. 400,000.00 x 0.005 = 2,000.00; principal 500.00; debt 399,500.00.
2. 399,500.00 x 0.005 = 1,997.50; principal 502.50; debt 398,997.50.

Interest saved: first installment 2,000.00 - 1,800.00 = **200.00**; second 1,997.50 - 1,796.50 = **201.00** (the offset's 200.00 plus 1.00 on the 200.00 less debt); both **401.00**.

## Truth table (spec section 4)

Periodic rate 0.5 percent, payment 1,500.00: debt 200,000.00 with offset 0 gives interest 1,000.00 and principal 500.00; offset 50,000.00 gives 750.00 and 750.00; offset 250,000.00 gives 0.00 and 1,500.00 (interest never negative); an overdrawn offset of -500.00 gives 1,000.00 and 500.00 (no extra interest).

## Scenario

Enter a 20,000.00 deposit into Offset A dated 2026-06-20: offset on 2026-07-15 becomes 60,000.00. Installment 1 (2026-06-15) is unchanged. Installment 2 interest (399,300.00 - 60,000.00) x 0.005 = 339,300.00 x 0.005 = **1,696.50**; principal **803.50**; debt after **398,496.50**.

## Assumptions to confirm on the first compare with the app

- The loan is set up with a monthly 6.00 percent rate and a 2,500.00 repayment, and the two installments are posted on 15 June and 15 July.
- The installments are booked on the loan alone here; paying them from a transaction account would change that account, so this slice keeps them apart from slice 1.
- Amounts are shown to the cent; the stored figure has four decimals, and every figure above is exact to the cent.
