import { EntityManager } from "typeorm";
import { TRANSACTION_NOTE_MAX_LENGTH } from "../common/transaction-note";

/** The tables that hold both a payee name snapshot and a description. */
const TABLES = ["transactions", "scheduled_transactions"] as const;

/**
 * Copy the payee name each row carries into its description, for the rows of
 * one payee that are about to be given another name. Must run BEFORE the merge
 * or rename overwrites `payee_name`. A row whose name does not change, or whose
 * description already mentions it, is left alone. An existing description is
 * kept and the name appended to it.
 */
export async function keepOldPayeeNameInDescription(
  m: EntityManager,
  userId: string,
  payee: { id: string; name: string },
  newName: string,
): Promise<void> {
  const oldName = "COALESCE(NULLIF(btrim(payee_name), ''), $3)";
  for (const table of TABLES) {
    await m.query(
      `UPDATE ${table}
          SET description = left(
                CASE WHEN COALESCE(btrim(description), '') = '' THEN ${oldName}
                     ELSE description || '; ' || ${oldName} END,
                $5)
        WHERE user_id = $1 AND payee_id = $2
          AND lower(${oldName}) <> lower($4)
          AND strpos(lower(COALESCE(description, '')), lower(${oldName})) = 0`,
      [userId, payee.id, payee.name, newName, TRANSACTION_NOTE_MAX_LENGTH],
    );
  }
}
