# Transfer matching (issue 148)

Two accounts imported separately record one transfer as two unrelated rows.
This suggests such pairs and links the one the user confirms.

## Candidate pair

Both rows belong to the user and are plain rows: not a transfer, a split, a
split child, a trade's cash leg or a foreign-currency entry, not VOID or
reconciled, and not zero. They sit in different accounts, hold the same currency, have exactly
opposite amounts, and are dated at most 3 days apart. Each row is offered in one
pair only, the closest dates first. At most 50 pairs are answered.

| Outgoing | Incoming | Offered |
|---|---|---|
| Everyday -50.00, 1 Dec | Savings +50.00, 3 Dec | yes |
| Everyday -50.00, 1 Dec | Savings +50.00, 5 Dec | no (4 days) |
| Everyday -50.00 | Everyday +50.00 | no (same account) |
| Everyday -50.00 AUD | Savings +50.00 USD | no (currencies differ) |

Cross-currency pairs are never guessed.

## Linking

One transaction: lock both rows, refuse a reconciled row under the strict lock,
re-check the candidate conditions, then set both as transfer legs of each other.
No amount changes, so no balance moves. Both legs take the outgoing row's
category, else the incoming row's (INV-CATEGORY-002), and the union of their
tags. Payee, memo, date and status of each row are unchanged. A refusal writes
nothing. Undo refuses it, as it does any conversion to a transfer.

## Unlinking

The edit form of a plain transfer between two of the user's accounts offers
"Unlink, keep both": both rows become ordinary transactions, no balance moves,
and a Transfer-type category is cleared. The strict reconciled lock refuses it.

## Editing a linked pair

The two rows can differ in date, description, reference or payee. An edit writes
only the fields it changes, and a changed field the two already differed on is
written to the edited side alone.

## In the edit form

Converting a row to a transfer, with its account, date and amount unchanged,
first looks for the candidate in the destination account and asks: link it, or
create a new other side as before.

## Not covered

Entering a brand-new transfer does not look for an existing row. A dismissed
suggestion returns after a reload.
