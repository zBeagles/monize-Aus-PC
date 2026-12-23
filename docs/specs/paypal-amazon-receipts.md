# Spec: PayPal and Amazon exports enrich bank transactions

Status: **approved; implemented.** Requested in the project thread by the
maintainer, who also chose the decisions in section 2. Section 6 says where
the code is.

A bank or card line says how much and when, not what was bought or from whom: a
card statement shows `PAYPAL *APPLE SERVICES` or `AMAZON AU`. A PayPal activity
export and an Amazon order export say what. This spec adds the two exports as a
second source of receipts for the pipeline that email receipts already use
(match, propose, review, approve). It writes no transaction of its own.

Read first: `docs/specs/email-receipt-matching.md` (matching and proposal
arithmetic), `docs/future-plans/email-receipts.md` (the review queue and
approval), INV-RECEIPT-003 and INV-RULE-001 in `docs/system-invariants.md`.

## 1. Recommendation

Reuse the email-receipt pipeline instead of building a parallel one. It already
matches a purchase to a transaction by amount and a date window, builds a split
proposal by line item with a category per line, queues it for review and
changes the ledger only on approval. The two exports differ from an email only
in how a purchase is read out of them, so the new code is two named sources,
PayPal and Amazon, each with its own upload, its own parser and its own review
labels, producing the same receipt rows. They are not a generic CSV mapper: a
source knows its export's columns, its quirks (section 3) and what its items
mean. The upload route sits beside the existing file import (`backend/src/email-receipts/import/email-receipt-import.service.ts`).
Matching is `backend/src/email-receipts/matching/match-receipt.ts` and the
proposal is `backend/src/email-receipts/proposal/build-receipt-proposal.ts`,
both unchanged except where section 2 says.

## 2. Decisions taken

| Question | Decision |
| --- | --- |
| Enrich existing transactions or create new ones | Enrich only. An export row with no matching bank line is listed for review, never written. |
| Date window | 3 days either side of the export row's date. |
| Amazon order with several items | One split per item, each with a category the user confirms. |
| Tax, shipping and discounts on an Amazon order | Folded into the items. The difference between the amount charged and the sum of the item lines is shared across the items in proportion to each line's price times quantity, every share rounded with `roundMoney`, and the rounding remainder goes to the largest line so the splits add up to the charged amount exactly. |
| Currency conversion | A PayPal payment in another currency is matched on the amount that reached the bank or card, in that account's currency: the funding row's amount, or the payment amount converted at the export row's own exchange rate. The rate comes from the file, never from a guess; where the file gives no rate and no funding amount, the receipt is listed as unmatched and says which figure is missing. An amount in the same currency as the account needs no conversion. |
| A refund row | Listed only, with the reason. It never proposes an enrichment and never touches the refund transaction. |
| Who decides | The system recommends a match and a split; the user is notified and approves, edits or rejects each one. Nothing is applied automatically. |

## 3. What each export is read as

**PayPal.** One purchase is a payment row (a merchant name, a negative amount, a
transaction ID) plus a funding row with no name for the same positive amount.
A pending or authorisation row that a completed row later repeats is ignored.
Each completed payment row becomes one receipt: date, merchant, amount, item
title when present, and the transaction ID as its external reference. The
funding row is not a receipt. It is the amount that reaches the bank or card,
so it supplies the amount matching looks for when the payment was funded from
a card or bank rather than from the PayPal balance.

**Amazon.** Item rows are grouped by order ID; the order-level fields appear on
the first row of an order only. Each order becomes one receipt: order date, the
amount the card was charged, one line per item (title, quantity, unit price)
and the order ID as its external reference. An order with a charged amount of
zero, or with no item rows, is listed as skipped with the reason.

Names, addresses and other recipient details in an export are not read, stored
or shown.

## 4. Matching

The receipt's amount is matched exactly to a transaction in the date window.
Where more than one transaction fits, the receipt is proposed against the
nearest date and the other candidates are shown. Where none fits, the receipt
goes to the unmatched list. Re-importing the same export skips a receipt whose
external reference is already stored (the unique key of the receipt store).

## 5. Open questions for the maintainer

None. Status moves to "approved" when the maintainer approves the pull request.

## 6. Where it is implemented

- The readers are `backend/src/email-receipts/exports/paypal-export.ts` and
  `backend/src/email-receipts/exports/amazon-export.ts` (`foldIntoItems` is the
  section 2 rule for tax, shipping and discounts). Each purchase becomes an
  `email_receipts` row of the person's mailbox with its reading already in
  `parsed` (`source` `paypal` or `amazon`, the matching `currency`), built by
  `exportReceiptRow` in `exports/export-receipt.ts`. Its uid is keyed on the
  transaction or order ID, so a re-upload stores nothing twice (INV-RECEIPT-002).
- The upload is `POST /email-receipts/mailbox/import-export?source=paypal|amazon`
  (`EmailReceiptExportImportService`), which then processes what is stored, as
  the email archive import does.
- In the pipeline an export row skips parser selection, schema.org and the
  forwarded-identity heal, matches with `EXPORT_MATCH_CONFIG`
  (`exports/export-match.ts`: exact amount, 3 days either side) against
  transactions in accounts of the reading's currency only, takes the nearest
  date with `preferNearestCandidate` and keeps the others as candidates, and is
  never auto-applied. A held row (`exportHold`: a refund, nothing charged, no
  items, no bank amount) keeps its state and reason on every pass.
- Nothing here writes a transaction: the proposal is the email pipeline's
  (INV-RECEIPT-003).
- No mail server is needed. Without one, `ensureStore` creates a mailbox row
  with `auth_method` `files` (no host or credential, never polled, not shown as
  a mailbox) to hold the rows; the email archive import does the same.
