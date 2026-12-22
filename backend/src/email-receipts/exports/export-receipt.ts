import { completeness } from "../parsing/parse-receipt";
import type {
  ExportReceiptHold,
  ExportReceiptSource,
  ParsedReceipt,
  ParsedReceiptItem,
} from "../parsing/receipt-parser.types";
import { EXPORT_RECEIPT_SOURCES } from "../parsing/receipt-parser.types";
import { deriveExportUid } from "../import/imported-uid";
import type { ReceiptRow } from "../poll/receipt-rows";

/**
 * One purchase read from an uploaded PayPal or Amazon export (spec
 * `docs/specs/paypal-amazon-receipts.md`), before it is stored as a receipt
 * row. Pure data: the readers (`paypal-export.ts`, `amazon-export.ts`) build
 * it, `exportReceiptRow` stores it, and the pipeline matches and proposes it
 * like an email whose reading is already known.
 */
export interface ExportReceipt {
  source: ExportReceiptSource;
  /** The PayPal transaction ID or the Amazon order ID: the receipt's identity. */
  externalRef: string;
  /** `YYYY-MM-DD`, the day of the payment or the order. */
  date: string;
  merchant: string;
  parsed: ParsedReceipt;
  /** The text a person reads on the receipt page; never a name or address. */
  summary: string[];
}

/** What a reader made of one file. */
export interface ExportReadResult {
  receipts: ExportReceipt[];
  /** Rows that are not a purchase (funding, authorisations, pending, transfers). */
  ignoredRows: number;
  /** Rows whose date or amount could not be read. */
  unreadableRows: number;
}

/** A file that is not the export it was uploaded as. */
export type ExportReadError = "not_recognised" | "empty";

/** The sender shown for an export row: never an address anyone wrote from. */
const EXPORT_SENDER: Record<ExportReceiptSource, string> = {
  paypal: "paypal.com",
  amazon: "amazon.com",
};

/** The name a proposal carries for an export row (`ReceiptProposalContext.parserName`). */
export const EXPORT_READER_NAME: Record<ExportReceiptSource, string> = {
  paypal: "PayPal export",
  amazon: "Amazon export",
};

const MAX_SUBJECT_CHARS = 500;
const MAX_ITEM_NAME_CHARS = 500;

export function isExportSource(value: unknown): value is ExportReceiptSource {
  return (
    typeof value === "string" &&
    (EXPORT_RECEIPT_SOURCES as readonly string[]).includes(value)
  );
}

/** The stored reading of an export row, or null for every email's. */
export function exportReadingOf(
  parsed: Record<string, unknown> | null | undefined,
): (ParsedReceipt & { source: ExportReceiptSource }) | null {
  if (!parsed || !isExportSource(parsed.source)) return null;
  return parsed as unknown as ParsedReceipt & { source: ExportReceiptSource };
}

/**
 * The reading of one export purchase: what was charged is both `total` and
 * `paid`, judged by the same completeness table as an email (an item with no
 * category leaves it `items_uncategorized`). A held row (a refund, nothing
 * charged, a missing bank amount) is never complete.
 */
export function exportReading(input: {
  source: ExportReceiptSource;
  orderId: string;
  payee: string | null;
  currency: string;
  chargedUnits: number | null;
  items: ParsedReceiptItem[];
  hold?: ExportReceiptHold;
}): ParsedReceipt {
  const base = {
    orderId: input.orderId,
    total: input.chargedUnits,
    paid: input.chargedUnits,
    payee: input.payee,
    reference: null,
    shipping: null,
    fees: [],
    discount: null,
    items: input.items.map((item) => ({
      ...item,
      name: item.name.slice(0, MAX_ITEM_NAME_CHARS),
    })),
    shippingCategoryId: null,
    feesCategoryId: null,
    discountCategoryId: null,
  };
  const reason = input.hold ? null : completeness(base);
  return {
    ...base,
    complete: !input.hold && reason === null,
    reason,
    source: input.source,
    currency: input.currency,
    ...(input.hold ? { exportHold: input.hold } : {}),
  };
}

/** The row an export purchase is stored as: `pending` unless it is held. */
export function exportReceiptRow(receipt: ExportReceipt): ReceiptRow {
  const hold = receipt.parsed.exportHold;
  const sender = EXPORT_SENDER[receipt.source];
  return {
    messageId: null,
    fromAddress: sender,
    fromDomain: sender,
    subject: `${EXPORT_READER_NAME[receipt.source]}: ${receipt.merchant}`.slice(
      0,
      MAX_SUBJECT_CHARS,
    ),
    // Noon UTC keeps the calendar day the match window is centred on.
    receivedAt: new Date(`${receipt.date}T12:00:00.000Z`),
    bodyText: receipt.summary.join("\n"),
    bodyHtml: null,
    forwardedBy: null,
    originalSentAt: null,
    uid: deriveExportUid(receipt.source, receipt.externalRef),
    status: hold ? hold.status : "pending",
    statusReason: hold ? hold.reason : null,
    parsed: receipt.parsed,
  };
}
