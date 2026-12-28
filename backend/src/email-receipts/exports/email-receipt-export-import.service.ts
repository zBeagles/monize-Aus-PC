import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { withScopedDb } from "../../common/db/scoped-db";
import { resolveUserDefaultCurrency } from "../../common/default-currency.util";
import { IMPORTED_UID_VALIDITY } from "../import/email-receipt-import.service";
import { EmailReceiptMailboxService } from "../mailbox/email-receipt-mailbox.service";
import type { ExportReceiptSource } from "../parsing/receipt-parser.types";
import { EmailReceiptPollService } from "../poll/email-receipt-poll.service";
import { insertReceiptRows } from "../poll/receipt-rows";
import { readAmazonExport } from "./amazon-export";
import { readAmazonOrderHistoryExport } from "./amazon-order-history-export";
import {
  exportReceiptRow,
  type ExportReadError,
  type ExportReadResult,
} from "./export-receipt";
import { readPaypalExport } from "./paypal-export";

/** What one uploaded export did. */
export interface ExportImportResult {
  source: ExportReceiptSource;
  /** Purchases, refunds and skipped orders read from the file. */
  receipts: number;
  /** Stored now (held ones included). */
  stored: number;
  /** Already stored by an earlier upload of the same purchase. */
  duplicates: number;
  /** Of `receipts`: listed only (a refund, nothing charged, no items, no bank amount). */
  held: number;
  ignoredRows: number;
  unreadableRows: number;
  error: ExportReadError | null;
  processed: number;
  busy: boolean;
}

/**
 * The upload of a PayPal activity or Amazon order export (spec
 * `docs/specs/paypal-amazon-receipts.md`): each purchase is stored as a
 * receipt row of the person's receipt store (no mail server needed) with its reading already filled in, in
 * one transaction, then the stored part of a poll runs under the poll lease,
 * as after an email archive import. The rows go through the same matching,
 * proposal and review as an email; nothing here touches a transaction.
 * Re-uploading a file stores nothing twice: the row's uid is keyed on the
 * transaction or order ID, under `ON CONFLICT (mailbox_id, uid_validity, uid)
 * DO NOTHING` (INV-RECEIPT-002).
 */
@Injectable()
export class EmailReceiptExportImportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly mailbox: EmailReceiptMailboxService,
    private readonly poll: EmailReceiptPollService,
  ) {}

  async importExport(
    userId: string,
    source: ExportReceiptSource,
    bytes: Buffer,
  ): Promise<ExportImportResult> {
    const view = await this.mailbox.ensureStore(userId);
    const text = bytes.toString("utf8");
    const read: ExportReadResult | { error: ExportReadError } =
      source === "paypal"
        ? readPaypalExport(text)
        : await readAmazonUpload(text, this.dataSource, userId);
    if ("error" in read) {
      return {
        source,
        receipts: 0,
        stored: 0,
        duplicates: 0,
        held: 0,
        ignoredRows: 0,
        unreadableRows: 0,
        error: read.error,
        processed: 0,
        busy: false,
      };
    }
    const rows = read.receipts.map(exportReceiptRow);
    const counts = await withScopedDb(this.dataSource, (m) =>
      insertReceiptRows(m, userId, view.id, IMPORTED_UID_VALIDITY, rows),
    );
    const { processed, busy } = await this.poll.processStoredNow(userId);
    return {
      source,
      receipts: rows.length,
      stored: counts.stored,
      duplicates: counts.duplicates,
      held: rows.filter((row) => row.status !== "pending").length,
      ignoredRows: read.ignoredRows,
      unreadableRows: read.unreadableRows,
      error: null,
      processed,
      busy,
    };
  }
}

/**
 * An Amazon upload is either the Chrome plugin's export or Amazon's own order
 * history export; the headers say which. Both become receipts of the same
 * source and go through the same review.
 */
async function readAmazonUpload(
  text: string,
  dataSource: DataSource,
  userId: string,
): Promise<ExportReadResult | { error: ExportReadError }> {
  const defaultCurrency = await resolveUserDefaultCurrency(dataSource, userId);
  const chrome = readAmazonExport(text, defaultCurrency);
  if (!("error" in chrome) || chrome.error !== "not_recognised") return chrome;
  return readAmazonOrderHistoryExport(text, defaultCurrency);
}
