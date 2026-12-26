import { EntityManager } from "typeorm";

/**
 * A transaction's investment option, kept in its history snapshot: deleting
 * the row cascades to `super_option_rows`, so undo has to file it again.
 */
export async function readSuperOptionId(
  m: EntityManager,
  userId: string,
  transactionId: string,
): Promise<string | null> {
  const rows: { option_id: string }[] | undefined = await m.query(
    `SELECT option_id FROM super_option_rows
      WHERE transaction_id = $1 AND user_id = $2`,
    [transactionId, userId],
  );
  return rows?.[0]?.option_id ?? null;
}

/** Files a restored row under its option again, if the option still exists. */
export async function restoreSuperOptionRow(
  m: EntityManager,
  userId: string,
  transactionId: string,
  optionId: unknown,
): Promise<void> {
  if (typeof optionId !== "string") return;
  await m.query(
    `INSERT INTO super_option_rows (user_id, transaction_id, option_id)
     SELECT $1, $2, id FROM super_fund_options WHERE id = $3 AND user_id = $1
     ON CONFLICT (transaction_id) DO NOTHING`,
    [userId, transactionId, optionId],
  );
}
