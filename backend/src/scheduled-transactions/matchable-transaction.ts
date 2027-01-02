import { ConflictException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { LEDGER_TOP_LEVEL_ONLY } from "../common/ledger-balance.sql";
import { returnedRows } from "../common/db/query-result";
import { investmentLinkedTransactionExclusion } from "../common/investment-filter.util";
import { tr } from "../i18n/translate";

/**
 * A register row that can pay an occurrence by itself: the owner's ordinary
 * transaction (no transfer leg, split, trade or VOID) that no occurrence claim
 * names yet. `$1` is the transaction idss, `$2` the user id.
 */
export const MATCHABLE_TRANSACTION_WHERE = `t.id = ANY($1::uuid[]) AND t.user_id = $2
  AND t.status <> 'VOID'
  AND t.is_transfer = false
  AND t.is_split = false
  AND ${LEDGER_TOP_LEVEL_ONLY}
  AND ${investmentLinkedTransactionExclusion("t")}
  AND NOT EXISTS (SELECT 1 FROM scheduled_transaction_postings p
                   WHERE p.transaction_id = t.id)`;

export function noLongerAMatch(): ConflictException {
  return new ConflictException(
    tr(
      "errors.scheduled.noLongerAMatch",
      "This transaction no longer matches that bill or deposit. Reload and try again.",
    ),
  );
}

/** Lock the row and refuse, inside the caller's transaction, if it cannot pay. */
export async function lockMatchableTransaction(
  m: EntityManager,
  userId: string,
  transactionId: string,
  accountId: string,
): Promise<void> {
  const rows = returnedRows<{ id: string }>(
    await m.query(
      `SELECT t.id FROM transactions t
        WHERE ${MATCHABLE_TRANSACTION_WHERE} AND t.account_id = $3
          FOR UPDATE OF t`,
      [[transactionId], userId, accountId],
    ),
  );
  if (rows.length === 0) throw noLongerAMatch();
}
