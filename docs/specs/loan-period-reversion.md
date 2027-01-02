# Spec: fixed-rate and interest-only periods

Status: approved 2027-01-02, with the fixed period changed to end the repayments.

## Behaviour

**Fixed-rate period.** When a mortgage has a Fixed-Rate Period (`term_months`),
its scheduled repayment stops at the period's end date: the schedule's end date
is the day before `term_end_date` (so 3 years from the first payment covers 36
monthly payments), or the loan-term end if that is earlier. Nothing reverts by itself: the user extends the period, or
moves the debt to a new mortgage. Extending or clearing the period moves or
removes the schedule's end date and resumes the repayments.

**Interest-only period.** An Interest Only mortgage gets an optional
"Interest-only period" (new nullable column `accounts.interest_only_months`).
Up to its end the repayment is interest alone. After it, each repayment is
principal and interest over the remaining loan term, on the debt and rate at
that date. Blank keeps today's behaviour: interest only for the whole term, the
balance repaid at the end.

Both periods can be edited later. A split loan gets them per portion, since each
portion is its own account.

**Where it applies.** The loan page, the reports, the debt payoff planner and
the reminder email say repayments stop only when the linked schedule's end date,
as the server states it, ends inside the period. A mortgage with no schedule or
no end date says nothing of the kind.

**Changing the period.** The period counts from the first payment (3 more years
on a 3-year period is 6). `term_end_date` is recomputed only when the term or the
first payment date changes. Clearing the period restores the loan-term end. A
schedule that had run out resumes at its first slot on or after today; nothing
is posted for the stopped months.

**Existing mortgages.** The migration sets the end date on active linked
schedules of mortgages with `term_months` and a period ending in the future.
Expired periods are left alone.

**Interest-only repayments are derived, never typed.** While interest only, the
repayment is the day-count interest of the period (6% on 300,000: 31 days
1,528.77, 28 days 1,380.82). The linked schedule refuses a changed regular
amount before writing (an extra-principal line stays editable) and the form
shows it read-only; a rate change states no payment. A posting re-derives the
total as the period's interest (plus extra-principal and fee lines), never
moving principal for a difference, so a stale template or a balance that moved
after pricing does not change what is due (pricing spec section 3). The final
bullet, overrides, a typed amount and settled bank debits keep their amounts.

## Worked examples (monthly, 300,000 over 30 years)

| Case | Repayment before | Repayment after |
| --- | --- | --- |
| Interest only for 5 years at 6%, 31-day period | 1,528.77 | about 1,961.67 (principal of the 1,932.90 annuity plus day-count interest) |
| Fixed 3 years at 5.5% | 1,703.37 | none: the schedule ends, 287,179.33 still owed |

## Missing data

- After a fixed period ends the debt stays owed; the reminder and the loan page
  say repayments have stopped and what to do.
- Interest-only period longer than the loan term: refused before writing.
- No loan term on an Interest Only mortgage with an interest-only period:
  refused before writing.

## Invariants

INV-LOAN-006 (dated installment pricing), INV-LOAN-007 (mortgage types) and
INV-LOAN-009 (dated payment). Backend and frontend schedules must agree.

## Tests

The two examples on both layers; a rate change and an extra repayment after the
interest-only end; the refusals; existing whole-term interest-only unchanged.
