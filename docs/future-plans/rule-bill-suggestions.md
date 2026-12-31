# Suggest rules and Bills & Deposits

Spec: `docs/specs/suggestions.md`. Tasks: `docs/future-plans/rule-bill-suggestions-tasks.md`.

Extends the account pages' recurring panel into one server answer used there, on Bills & Deposits and on Rules, with dismissals kept three years in `suggestion_dismissals`. Suggestions are computed on request (no cron).

Trade-off: fixed rules work offline and can be explained, but miss irregular or oddly described payments.
