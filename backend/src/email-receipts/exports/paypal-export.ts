import {
  cell,
  detectDayOrder,
  hasHeaders,
  parseCurrencyCode,
  parseExportAmount,
  parseExportDate,
  readExportCsv,
  unitsText,
  type ExportCsvRow,
} from "./export-csv";
import {
  exportReading,
  type ExportReadError,
  type ExportReadResult,
  type ExportReceipt,
} from "./export-receipt";

/**
 * A PayPal activity export (Activity > Statements > Activity download, CSV) as
 * receipts (spec `docs/specs/paypal-amazon-receipts.md` section 3). Pure.
 *
 * One purchase is a completed payment row (a merchant name, a negative amount,
 * a transaction ID) and, when a card or bank paid for it, a funding row with
 * no name for the same positive amount at the same date and time. The funding
 * row is not a receipt: it is what reached the bank or card, so its amount and
 * currency are what matching looks for. With no funding row, a currency
 * conversion at the same moment gives the amount in the other currency; with
 * neither, the payment's own amount and currency are used, unless the row
 * states an exchange rate, in which case the bank's figure is missing and the
 * receipt is listed as unmatched with that reason. A refund is listed and never
 * proposed. A pending or authorisation row is ignored: the completed row that
 * repeats it is the purchase. Names other than the merchant's, addresses and
 * emails are never read.
 */

/** The columns every PayPal activity CSV has (`gross` stands in for `amount` in some layouts). */
const REQUIRED = ["date", "time", "name", "type", "status", "currency"];

const ORDER_NUMBER_TITLE = /^order\s*(number|no\.?|#)/i;

type RowKind = "payment" | "funding" | "conversion" | "refund" | "other";

interface PaypalRow {
  date: string;
  moment: string;
  name: string;
  type: string;
  completed: boolean;
  currency: string;
  amount: number;
  transactionId: string;
  itemTitle: string;
  hasRate: boolean;
  kind: RowKind;
}

function kindOf(
  name: string,
  type: string,
  amount: number,
  completed: boolean,
): RowKind {
  const t = type.toLowerCase();
  if (t.includes("currency conversion")) return "conversion";
  if (t.includes("authori") || t.includes("hold")) return "other";
  if (t.includes("refund") || t.includes("reversal")) {
    return amount > 0 && completed ? "refund" : "other";
  }
  if (name === "" && amount > 0) return "funding";
  if (name !== "" && amount < 0 && completed) return "payment";
  return "other";
}

function readRow(row: ExportCsvRow, date: string): PaypalRow | null {
  const amount = parseExportAmount(cell(row, "amount", "gross"));
  const currency = parseCurrencyCode(cell(row, "currency"));
  if (amount === null || currency === null) return null;
  const name = cell(row, "name");
  const type = cell(row, "type");
  const completed = cell(row, "status").toLowerCase() === "completed";
  return {
    date,
    moment: `${date} ${cell(row, "time")} ${cell(row, "time zone")}`,
    name,
    type,
    completed,
    currency,
    amount,
    transactionId: cell(row, "transaction id"),
    itemTitle: cell(row, "item title"),
    hasRate: cell(row, "exchange rate") !== "",
    kind: kindOf(name, type, amount, completed),
  };
}

/**
 * The amount and currency that reached the bank or card for one payment:
 * `null` when the file states an exchange rate but neither a funding row nor
 * a conversion gives the converted figure.
 */
function bankAmount(
  payment: PaypalRow,
  moment: readonly PaypalRow[],
): { units: number; currency: string } | null {
  const payments = moment.filter((row) => row.kind === "payment");
  const funding = moment.filter((row) => row.kind === "funding");
  // One payment at this moment: its funding row, whatever its amount. Several:
  // the funding row of the same amount and currency.
  const funded =
    payments.length === 1
      ? funding[0]
      : funding.find(
          (row) =>
            row.amount === -payment.amount && row.currency === payment.currency,
        );
  if (funded) return { units: funded.amount, currency: funded.currency };
  const converted = moment.find(
    (row) =>
      row.kind === "conversion" &&
      row.amount < 0 &&
      row.currency !== payment.currency,
  );
  if (converted) {
    return { units: -converted.amount, currency: converted.currency };
  }
  if (payment.hasRate) return null;
  return { units: -payment.amount, currency: payment.currency };
}

function summary(
  payment: PaypalRow,
  bank: { units: number; currency: string } | null,
  refund: boolean,
): string[] {
  const lines = [
    refund
      ? `PayPal refund from ${payment.name}`
      : `PayPal payment to ${payment.name}`,
    `Date: ${payment.date}`,
    `Amount: ${unitsText(Math.abs(payment.amount))} ${payment.currency}`,
  ];
  if (bank && bank.currency !== payment.currency) {
    lines.push(
      `Charged to the bank or card: ${unitsText(bank.units)} ${bank.currency}`,
    );
  }
  if (payment.itemTitle !== "") lines.push(`Item: ${payment.itemTitle}`);
  lines.push(`Transaction ID: ${payment.transactionId}`);
  return lines;
}

export function readPaypalExport(
  text: string,
): ExportReadResult | { error: ExportReadError } {
  const table = readExportCsv(text);
  if (
    !hasHeaders(table, REQUIRED) ||
    !(table.headers.includes("amount") || table.headers.includes("gross")) ||
    !table.headers.includes("transaction id")
  ) {
    return { error: "not_recognised" };
  }
  if (table.rows.length === 0) return { error: "empty" };
  const order = detectDayOrder(table.rows.map((row) => cell(row, "date")));
  let unreadableRows = 0;
  const rows: PaypalRow[] = [];
  for (const raw of table.rows) {
    const date = parseExportDate(cell(raw, "date"), order);
    const row = date === null ? null : readRow(raw, date);
    if (row === null) unreadableRows++;
    else rows.push(row);
  }
  const byMoment = new Map<string, PaypalRow[]>();
  for (const row of rows) {
    const list = byMoment.get(row.moment) ?? [];
    list.push(row);
    byMoment.set(row.moment, list);
  }

  const receipts: ExportReceipt[] = [];
  const seen = new Set<string>();
  let ignoredRows = 0;
  for (const row of rows) {
    const isPurchase = row.kind === "payment" || row.kind === "refund";
    if (
      !isPurchase ||
      row.transactionId === "" ||
      seen.has(row.transactionId)
    ) {
      ignoredRows++;
      continue;
    }
    seen.add(row.transactionId);
    const refund = row.kind === "refund";
    const bank = refund
      ? { units: row.amount, currency: row.currency }
      : bankAmount(row, byMoment.get(row.moment) ?? []);
    // An "Order number: ..." title (eBay) names no item: the merchant does,
    // and a category filed under it before is found again.
    const itemName =
      row.itemTitle !== "" && !ORDER_NUMBER_TITLE.test(row.itemTitle)
        ? row.itemTitle
        : row.name;
    const hold = refund
      ? ({ status: "ignored", reason: "export_refund" } as const)
      : bank === null
        ? ({ status: "unmatched", reason: "export_fx_missing" } as const)
        : undefined;
    receipts.push({
      source: "paypal",
      externalRef: row.transactionId,
      date: row.date,
      merchant: row.name,
      parsed: exportReading({
        source: "paypal",
        orderId: row.transactionId,
        payee: row.name,
        currency: bank?.currency ?? row.currency,
        chargedUnits: bank?.units ?? null,
        items:
          bank === null || refund
            ? []
            : [
                {
                  name: itemName,
                  qty: 1,
                  amount: bank.units,
                  categoryId: null,
                },
              ],
        hold,
      }),
      summary: summary(row, bank, refund),
    });
  }
  return { receipts, ignoredRows, unreadableRows };
}
