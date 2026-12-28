import { EntityManager } from "typeorm";
import { TRANSACTION_NOTE_MAX_LENGTH } from "../common/transaction-note";

/** The tables that hold both a payee name snapshot and a description. */
const TABLES = ["transactions", "scheduled_transactions"] as const;

/**
 * Copy the payee name each row carries into its description, for the rows of
 * one payee that are about to be given another name. Must run BEFORE the merge
 * or rename overwrites `payee_name`. A row whose name does not change, or whose
 * description already mentions it, is left alone. An existing description is
 * kept and the name appended to it; where the result would not fit the note
 * limit the row is left unchanged, so no existing text is ever cut.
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
          SET description = CASE WHEN COALESCE(btrim(description), '') = '' THEN ${oldName}
                     ELSE description || '; ' || ${oldName} END
        WHERE user_id = $1 AND payee_id = $2
          AND lower(${oldName}) <> lower($4)
          AND strpos(lower(COALESCE(description, '')), lower(${oldName})) = 0
          AND (COALESCE(btrim(description), '') = ''
               OR char_length(description || '; ' || ${oldName}) <= $5)`,
      [userId, payee.id, payee.name, newName, TRANSACTION_NOTE_MAX_LENGTH],
    );
  }
}

/**
 * The description of a new row whose payee an alias replaced: the text the file
 * or bank gave is kept in it, by the same rules as a merge above.
 */
export function withOriginalPayee(
  description: string | null | undefined,
  originalName: string,
  payeeName: string,
): string | null {
  const current = description ?? null;
  const original = originalName.trim();
  const has = (current ?? "").toLowerCase();
  if (
    !original ||
    original.toLowerCase() === payeeName.toLowerCase() ||
    has.includes(original.toLowerCase())
  ) {
    return current;
  }
  if (!current?.trim()) return original.slice(0, TRANSACTION_NOTE_MAX_LENGTH);
  const combined = `${current}; ${original}`;
  return combined.length <= TRANSACTION_NOTE_MAX_LENGTH ? combined : current;
}
