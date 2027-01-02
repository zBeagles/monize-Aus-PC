# Loan daily interest

Status: implemented (INV-LOAN-013). Australian lender practice.

## 1. What it is

Each loan or mortgage has an interest calculation setting, `accounts.interest_accrual`:

- `DAILY` (the default; every existing loan is migrated to it): interest accrues every
  day at `annual rate / 365` on that day's balance less the offset accounts' money, and
  is charged once per instalment.
- `MONTHLY`: the earlier method. Each instalment is priced once at the annual rate
  divided by the periods per year (`docs/specs/loan-offset-accounts.md` section 4).

An Interest Only mortgage is always `DAILY`, whatever the column holds
(`interestAccrualFor`, `accrualOf`). Its first installment, preview, bullet and
first projected row, which have no previous instalment date, charge the days of
one cadence ending on the due date.

## 2. Rules (DAILY)

- A 365-day year, always: no leap-year adjustment.
- A payment on the instalment date lowers the balance from that day, so the
  instalment's own day belongs to the next period. An instalment charges the days
  `[previous instalment date, this instalment date)`.
- The offset is read day by day too: an instalment paid from an offset account lowers
  it from the day it leaves.
- The rate is the one dated to each day (a rate change mid-period applies from its
  effective date).
- The daily amounts are summed unrounded and rounded once per instalment.

## 3. Where it applies

| Surface | How |
|---|---|
| Template advancement, posting | `resolveInstallmentCore` reads each day of the period from the ledger (`accruedInterestFromLedger`). |
| Projected bills, settlement of an imported debit | The balance at the instalment is held over the period (`periodDays`). |
| Loan detail projection, overpayment simulator, reports | `generateLoanSchedule` charges `periodInterest` for the days since the previous row. |

Where no previous instalment date is known (the first projected row, the setup and
rate-update previews) the monthly-equivalent figure is used, which equals a period of
`365 / periods per year` days.

## 4. Truth table

6% a year, 150,000 bearing (debt 200,000, offset 50,000):

| Days in period | Interest |
|---:|---:|
| 28 | 690.4110 |
| 30 | 739.7260 |
| 31 | 764.3836 |

A loan with 100,000 owing for 10 days, then 90,000 bearing for 21 days: (10 x 100,000 +
21 x 90,000) x 6% / 365 = 475.0685.

## 5. Known gaps

See INV-LOAN-013.
