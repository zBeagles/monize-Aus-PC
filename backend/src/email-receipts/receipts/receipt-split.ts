import { randomUUID } from "crypto";
import { BadRequestException } from "@nestjs/common";
import type { EntityManager } from "typeorm";
import { returnedRows } from "../../common/db/query-result";
import { tr } from "../../i18n/translate";
import type { EmailReceipt } from "../entities/email-receipt.entity";
import { summary } from "../exports/amazon-export";
import { exportReading, exportReadingOf } from "../exports/export-receipt";
import { deriveExportUid } from "../import/imported-uid";
import type { ParsedReceiptItem } from "../parsing/receipt-parser.types";
import {
  deleteLockedReceipt,
  lockReceipt,
  receiptApplied,
  receiptAppliedConflict,
  unmatchLockedReceipt,
} from "./receipt-disposal";

const splitRefused = (): BadRequestException =>
  new BadRequestException(
    tr(
      "errors.emailReceipts.splitNotPossible",
      "Only an Amazon purchase with two or more items can be split, and at least one item must stay behind.",
    ),
  );

/** The stored reading and text of a purchase made of these items. */
function purchaseOf(
  reading: NonNullable<ReturnType<typeof exportReadingOf>>,
  receivedAt: Date,
  items: ParsedReceiptItem[],
): { parsed: string; body: string } {
  const orderId = reading.orderId as string;
  const currency = reading.currency as string;
  // Item amounts are whole 1/10000 units, so this sum is exact.
  const chargedUnits = items.reduce((sum, item) => sum + item.amount, 0);
  const parsed = exportReading({
    source: "amazon",
    orderId,
    payee: reading.payee,
    currency,
    chargedUnits,
    items,
  });
  const body = summary(
    {
      orderId,
      date: receivedAt.toISOString().slice(0, 10),
      currency,
      chargedUnits,
      items: items.map((item) => ({
        name: item.name,
        qty: item.qty ?? 1,
        lineUnits: item.amount,
      })),
      unreadable: false,
    },
    currency,
  ).join("\n");
  return { parsed: JSON.stringify(parsed), body };
}

/** Store a new set of items on a locked, already unmatched purchase. */
async function rewrite(
  m: EntityManager,
  userId: string,
  id: string,
  purchase: { parsed: string; body: string },
): Promise<void> {
  await m.query(
    `UPDATE email_receipts
        SET parsed = $3::jsonb, body_text = $4, status = 'pending',
            status_reason = NULL
      WHERE id = $1 AND user_id = $2`,
    [id, userId, purchase.parsed, purchase.body],
  );
}

/**
 * Move some items of a locked Amazon purchase into a purchase of their own, for
 * an order paid by more than one transaction. Both parts are left unmatched and
 * `pending`, each totalling its own items, for the caller to match. The original
 * row keeps its identity, so uploading the file again adds nothing back. Every
 * refusal is thrown before anything is written. Returns the new purchase's id.
 */
export async function splitLockedReceipt(
  m: EntityManager,
  userId: string,
  receipt: EmailReceipt,
  itemIndexes: readonly number[],
): Promise<string> {
  const reading = exportReadingOf(receipt.parsed);
  const chosen = new Set(itemIndexes);
  if (
    reading === null ||
    reading.source !== "amazon" ||
    reading.exportHold !== undefined ||
    receipt.status === "ignored" ||
    chosen.size === 0 ||
    chosen.size >= reading.items.length ||
    [...chosen].some((index) => index < 0 || index >= reading.items.length)
  ) {
    throw splitRefused();
  }
  if (await receiptApplied(m, userId, receipt)) throw receiptAppliedConflict();

  const orderId = reading.orderId as string;
  const part = (items: ParsedReceiptItem[]) =>
    purchaseOf(reading, receipt.receivedAt, items);
  const moved = part(reading.items.filter((_, index) => chosen.has(index)));
  const kept = part(reading.items.filter((_, index) => !chosen.has(index)));

  await unmatchLockedReceipt(m, userId, receipt);
  await rewrite(m, userId, receipt.id, kept);
  const inserted = returnedRows<{ id: string }>(
    await m.query(
      `INSERT INTO email_receipts
         (user_id, mailbox_id, uid_validity, uid, from_address, from_domain,
          subject, received_at, body_text, status, parsed)
       SELECT user_id, mailbox_id, uid_validity, $3::bigint, from_address,
              from_domain, subject, received_at, $4, 'pending', $5::jsonb
         FROM email_receipts
        WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [
        receipt.id,
        userId,
        deriveExportUid("amazon", `${orderId}#${randomUUID()}`),
        moved.body,
        moved.parsed,
      ],
    ),
  );
  return inserted[0].id;
}

const mergeRefused = (): BadRequestException =>
  new BadRequestException(
    tr(
      "errors.emailReceipts.mergeNotPossible",
      "This order has no other unapplied part to merge.",
    ),
  );

/**
 * Put every unapplied, unignored part of one Amazon order back into a single
 * purchase. The part that kept the upload's identity survives when it is among
 * them, so uploading the file again adds nothing back. Returns the survivor's id.
 */
export async function mergeOrderParts(
  m: EntityManager,
  userId: string,
  id: string,
): Promise<string> {
  const rows = returnedRows<{ id: string }>(
    await m.query(
      `SELECT o.id
         FROM email_receipts r
         JOIN email_receipts o
           ON o.user_id = r.user_id
          AND o.parsed->>'source' = 'amazon'
          AND o.parsed->>'orderId' = r.parsed->>'orderId'
        WHERE r.id = $1 AND r.user_id = $2
        ORDER BY o.id
          FOR UPDATE OF o`,
      [id, userId],
    ),
  );
  const parts: EmailReceipt[] = [];
  for (const row of rows) {
    const part = await lockReceipt(m, userId, row.id);
    if (!part || part.status === "ignored") continue;
    if (await receiptApplied(m, userId, part)) continue;
    parts.push(part);
  }
  if (parts.length < 2 || !parts.some((part) => part.id === id)) {
    throw mergeRefused();
  }
  const reading = exportReadingOf(parts[0].parsed)!;
  const original = deriveExportUid("amazon", reading.orderId as string);
  const keeper = parts.find((p) => String(p.uid) === original) ?? parts[0];
  const ordered = [keeper, ...parts.filter((p) => p !== keeper)];
  const merged = purchaseOf(
    reading,
    keeper.receivedAt,
    ordered.flatMap((p) => exportReadingOf(p.parsed)!.items),
  );
  await unmatchLockedReceipt(m, userId, keeper);
  for (const other of ordered.slice(1)) {
    await deleteLockedReceipt(m, userId, other);
  }
  await rewrite(m, userId, keeper.id, merged);
  return keeper.id;
}

/** A line of the same order that is in another purchase, and where that one is. */
export interface OtherPartLine {
  name: string;
  /** The line total in 1/10000 units. */
  amount: number;
  /** The transaction its purchase is matched to; null when it has none. */
  transaction: { date: string; amount: number; currencyCode: string } | null;
}

/** The lines of one Amazon order that purchases other than `id` hold. */
export async function readOtherPartLines(
  m: EntityManager,
  userId: string,
  id: string,
): Promise<OtherPartLine[]> {
  const rows = returnedRows<{
    parsed: { items?: ParsedReceiptItem[] };
    tx_date: string | null;
    tx_amount: string | null;
    tx_currency: string | null;
  }>(
    await m.query(
      `SELECT o.parsed, TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS tx_date,
              t.amount AS tx_amount, t.currency_code AS tx_currency
         FROM email_receipts r
         JOIN email_receipts o
           ON o.user_id = r.user_id AND o.id <> r.id
          AND o.parsed->>'source' = 'amazon'
          AND o.parsed->>'orderId' = r.parsed->>'orderId'
         LEFT JOIN transactions t
           ON t.id = o.transaction_id AND t.user_id = o.user_id
        WHERE r.id = $1 AND r.user_id = $2
        ORDER BY o.created_at, o.id`,
      [id, userId],
    ),
  );
  return rows.flatMap((row) => {
    const transaction =
      row.tx_date === null
        ? null
        : {
            date: row.tx_date,
            amount: Number(row.tx_amount),
            currencyCode: row.tx_currency as string,
          };
    return (row.parsed.items ?? []).map((item) => ({
      name: item.name,
      amount: item.amount,
      transaction,
    }));
  });
}
