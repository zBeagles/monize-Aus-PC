import { EntityManager } from "typeorm";

/**
 * Switches off every per-feature internet toggle a user holds outside
 * `user_preferences`: the daily bank sync of each connection and the polling of
 * the receipt mailbox. The two that live on `user_preferences`
 * (`allow_external_lookups`, `payee_contact_lookup_enabled`) are part of the
 * caller's own preference write.
 *
 * Called when the master internet switch changes, in the same transaction, so
 * each feature stays off until the user switches it on again.
 */
export async function switchOffInternetFeatures(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  await manager.query(
    "UPDATE bank_sync_connections SET auto_sync = false WHERE user_id = $1 AND auto_sync = true",
    [userId],
  );
  await manager.query(
    "UPDATE email_receipt_mailboxes SET enabled = false WHERE user_id = $1 AND enabled = true",
    [userId],
  );
}
