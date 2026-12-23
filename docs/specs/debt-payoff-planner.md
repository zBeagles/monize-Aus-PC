# Debt payoff planner

Status: implemented. A report (Reports, Debt and Loans) that projects every debt
together. Client only: it stores nothing and writes nothing.

## 1. What it is

The reader chooses an extra amount a month and an order. The planner answers,
for that order, which debt is paid off first, when each is paid off, when the
last one is, and the interest paid from today. It compares three plans:

| Plan | Extra | Finished repayments roll over | Order |
|---|---|---|---|
| Minimum repayments only | none | no | none |
| Highest rate first | yes | yes | annual rate, highest first |
| Smallest balance first | yes | yes | balance, smallest first |

## 2. Which debts

Open `LOAN`, `MORTGAGE`, `CREDIT_CARD` and `LINE_OF_CREDIT` accounts that owe
money. The reader can leave one out (a card cleared every month, say); a debt
left out is not part of any figure and is not a gap. One currency at a time:
debts in different currencies are planned separately, never converted or added.

## 3. Pricing

Every debt is priced by `generateLoanSchedule`, the engine the loan pages use.
The planner does no interest arithmetic of its own.

- Loans and mortgages take `buildLoanProjectionInput` with the loan anchor, as
  the loan page does (INV-LOAN-006): the next scheduled repayment and the debt
  through it, the rate and repayment resolved from history, future rate
  changes, the offset balance (held constant) and the account's daily or
  monthly accrual. With no extra and no roll-over, a loan's payoff date and
  interest are those of its loan page. An interest-only mortgage's schedule
  ends in a lump sum, which is said beside it.
- Credit cards and lines of credit are priced monthly (annual rate / 12) at a
  fixed monthly repayment the reader enters (pre-filled from the account's
  payment amount when its frequency is monthly or unset). A missing rate can be entered in the planner. A real card's
  falling minimum is not modelled.

## 4. Extra money and roll-over

- The extra is paid monthly, the first one a month from today, to the first
  unpaid debt in the plan's order, as an extra repayment (shorten term). It
  reaches the loan on its first repayment on or after that date.
- When a debt is paid off, from then on its repayment (at its own frequency),
  what was left of its final repayment and any extra not used go to the first
  unpaid debt in the order. This also applies to a debt that finishes on its
  own before the debts ahead of it.
- Events are processed in date order: money freed on a date never changes a
  repayment dated before it.
- In "highest rate first", once a debt's balance is down to what its offset
  accounts hold, extra money saves nothing there and moves to the next debt. It
  comes back only when no other debt is left. A debt already covered ranks as
  rate 0.
- A rate overstates what extra saves on a loan with an offset, because the
  saving stops when the balance would have reached the offset anyway. "Highest
  rate first" therefore also projects the order with offset loans last and
  keeps whichever costs less interest.
- A LINEAR mortgage takes the extra as "shorten term". Where its constant
  principal is unknown, and for INTEREST_ONLY, the account's own rule stands:
  the instalment falls as extra is paid, and that fall is not sent elsewhere.
- A balloon is never treated as a repayment that carries on.
- The plan does not re-rank part way, so a later rate change does not change the
  order.

## 5. Missing and impossible figures

| Case | Treatment |
|---|---|
| No rate, repayment, frequency or other term | Debt listed with the reason. No debt-free date or total interest. |
| Repayment does not cover interest from the start | Debt listed as never paid off; extra money is not sent to it. No debt-free date or total interest. |
| Repayment stops covering interest after a rate rise | Extra money is sent until then; if the debt is not cleared by that date it is listed as above and later money goes elsewhere. |
| Longer than the projection horizon | Its payoff and interest unknown; same for the plan. |
| No debts | Empty state. |

A debt-free date and a total interest are shown only when every included debt
is paid off. A saving against minimum repayments is shown only when both plans
have the figure.

## 6. Example

Two debts at monthly accrual, 0% for clarity: A owes 300 paying 100, B owes
600 paying 100, extra 100, smallest balance first.

| Month | A paid | B paid | A owes | B owes |
|---|---:|---:|---:|---:|
| 1 | 200 | 100 | 100 | 500 |
| 2 | 100 (+100 unused) | 200 | 0 | 300 |
| 3 | - | 300 | 0 | 0 |

Without the extra, B takes 6 months.

## 7. Known limits

- Offset balances stay at today's figure, including after other debts finish.
- Redraw, fees for paying a fixed loan early and balance-transfer offers are not
  modelled.
