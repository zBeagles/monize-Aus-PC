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

# Slice 2: home loan with offset accounts (daily accrual)

Status: DRAFT, same rules as slice 1. Files: `ledger-loan.json`, `expected-loan.json`. Beagle chose (2026-12-19) daily accrual as the target and instalments paid from an offset account.

**Known gap.** The app today prices interest once per instalment (annual rate / 12 on the debt less offsets at the instalment date; `docs/specs/loan-offset-accounts.md` section 4). A check against these figures fails until the app accrues daily. That is a separate change needing its own spec, not part of this plan's PR.

## Rules used

- Daily rate = annual rate / 100 / 365 = 0.06 / 365 (actual days over 365).
- Each day's interest = (debt - offset) x daily rate, with offset = sum over linked accounts of max(0, balance), so an overdrawn account offsets nothing (`docs/specs/loan-offset-accounts.md` section 3).
- Interest is added up over the days from the previous instalment date (or the loan's opening date) up to but not including the instalment date, then charged on the instalment date, rounded once to the cent.
- The payment (2,500.00) comes out of Offset B on the instalment date, so Offset B falls and the debt falls by payment less interest from that day on.

## Instalment 1: 2026-06-15 (14 days, 1 to 14 June)

Debt 400,000.00; offsets A 30,000.00 + B 10,000.00 + C 0.00 = 40,000.00. Interest = 360,000.00 x 0.06 x 14 / 365 = 302,400.00 / 365 = 828.4932, which is **828.49**. Principal 2,500.00 - 828.49 = **1,671.51**. Debt after **398,328.49**. Offset B after the payment **7,500.00**.

## Instalment 2: 2026-07-15 (30 days, 15 June to 14 July)

Offsets A 30,000.00 + B 7,500.00 = 37,500.00. Interest = (398,328.49 - 37,500.00) x 0.06 x 30 / 365 = 360,828.49 x 1.8 / 365 = 1,779.4282, which is **1,779.43**. Principal **720.57**. Debt after **397,607.92**. Offset B after the payment **5,000.00**.

## Same loan with no offsets (for interest saved)

1. 400,000.00 x 0.06 x 14 / 365 = 920.5479, **920.55**; debt after 400,000.00 - (2,500.00 - 920.55) = 398,420.55.
2. 398,420.55 x 0.06 x 30 / 365 = 1,964.8137, **1,964.81**; debt after 397,885.36.

Interest saved: first 920.55 - 828.49 = **92.06**; second 1,964.81 - 1,779.43 = **185.38**; both **277.44**.

## Cap

An offset larger than the debt (debt 200,000.00, offset 250,000.00) charges **0.00** for every day, never a negative amount.

## Scenario

Enter a 20,000.00 deposit into Offset A dated 2026-06-20. Instalment 1 is unchanged. Instalment 2: 5 days (15 to 19 June) at offsets 37,500.00 and 25 days (20 June to 14 July) at offsets 57,500.00. Interest = 360,828.49 x 0.06 x 5 / 365 + 340,828.49 x 0.06 x 25 / 365 = 296.5690 + 1,400.6674 = 1,697.2364, which is **1,697.24**. Principal **802.76**. Debt after **397,525.73**.

## Assumptions to confirm when the app first accrues daily

- 365 days in every year, including a leap year (actual/365).
- A day's interest uses that day's balances, and a payment on the instalment date reduces the balance from that day onward.
- Interest is rounded once per instalment, not per day.
