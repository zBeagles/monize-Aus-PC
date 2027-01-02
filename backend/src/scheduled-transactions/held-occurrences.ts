import { EntityManager } from "typeorm";
import { returnedRows } from "../common/db/query-result";

/**
 * The slot (YYYY-MM-DD) each schedule holds for a matched transaction that is
 * not yet reconciled. A held occurrence is neither due nor projected: its money
 * is already in the ledger.
 */
export async function loadHeldSlots(
  m: EntityManager,
  scheduleIds: readonly string[],
): Promise<Map<string, string>> {
  if (scheduleIds.length === 0) return new Map();
  const rows = returnedRows<{ id: string; d: string }>(
    await m.query(
      `SELECT scheduled_transaction_id AS id,
              TO_CHAR(original_due_date, 'YYYY-MM-DD') AS d
         FROM scheduled_transaction_postings
        WHERE pending AND scheduled_transaction_id = ANY($1::uuid[])`,
      [scheduleIds],
    ),
  );
  return new Map((rows ?? []).map((row) => [row.id, row.d]));
}
