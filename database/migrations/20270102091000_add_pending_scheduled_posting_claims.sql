-- A claim made by Match/Merge on a transaction that is not yet reconciled: the
-- occurrence is held (not posted, not projected) until it is.
ALTER TABLE scheduled_transaction_postings
    ADD COLUMN IF NOT EXISTS pending BOOLEAN NOT NULL DEFAULT false;
