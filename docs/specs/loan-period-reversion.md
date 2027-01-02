# Spec: fixed-rate and interest-only periods that revert

Status: draft, awaiting approval. No code yet.

## Behaviour

**Fixed-rate period.** A mortgage keeps its existing Fixed-Rate Period
(`term_months`). A new optional field, "Rate after the fixed period", records a
rate change dated at the period's end (a `loan_rate_changes` row) with the
principal and interest repayment recalculated over the remaining term.

**Interest-only period.** An Interest Only mortgage gets an optional
"Interest-only period" (new nullable column `accounts.interest_only_months`).
Up to its end the repayment is interest alone. After it, each repayment is
principal and interest over the remaining loan term, on the debt and rate at
that date. Blank keeps today's behaviour: interest only for the whole term, the
balance repaid at the end.

Both fields can be edited later. A split loan gets them per portion, since each
portion is its own account.

## Worked examples (monthly, 300,000 over 30 years)

| Case | Repayment before | Repayment after |
| --- | --- | --- |
| Interest only for 5 years at 6% | 1,500.00 | 1,932.90 (300 repayments left) |
| Fixed 3 years at 5.5%, then 6.5% | 1,703.37 | 1,882.62 (on 287,179.33, 324 left) |

## Missing data

- No rate after the fixed period: the fixed rate carries on, and the existing
  reminder says the period is ending. Nothing is guessed.
- Interest-only period longer than the loan term: refused before writing.
- No loan term on an Interest Only mortgage with an interest-only period:
  refused before writing.

## Invariants

INV-LOAN-006 (dated installment pricing), INV-LOAN-007 (mortgage types) and
INV-LOAN-009 (dated payment). Backend and frontend schedules must agree.

## Tests

The two examples on both layers; a rate change and an extra repayment after the
interest-only end; the refusals; existing whole-term interest-only unchanged.
