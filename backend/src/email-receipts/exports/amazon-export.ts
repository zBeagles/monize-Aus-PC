import { moneyUnits, roundMoney } from "../../common/round.util";
import type { ParsedReceiptItem } from "../parsing/receipt-parser.types";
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
 * An Amazon order history export (CSV) as receipts (spec
 * `docs/specs/paypal-amazon-receipts.md` sections 2 and 3). Pure.
 *
 * Item rows are grouped by order ID; the order-level fields (the date, the
 * currency, the amount the card was charged) are read from the first row of
 * an order that carries them. Each order is one receipt with one line per item
 * (title, quantity, unit price times quantity). The difference between the
 * charged amount and the item lines (tax, shipping, discounts) is shared
 * across the items by `foldIntoItems`. An order with nothing charged or with
 * no item rows is listed as skipped with the reason. Recipient names and
 * addresses are never read.
 */

const REQUIRED = ["order id", "order date", "item title"];
/** Cents: a split a bank line can hold. */
const SHARE_DECIMALS = 2;
const UNITS_PER_MONEY = 10_000;

interface AmazonItem {
  name: string;
  qty: number;
  lineUnits: number;
}

export interface AmazonOrder {
  orderId: string;
  date: string | null;
  currency: string | null;
  chargedUnits: number | null;
  items: AmazonItem[];
  unreadable: boolean;
}

/**
 * The item lines with the difference between `chargedUnits` and their sum
 * shared across them in proportion to each line, every share rounded to the
 * cent with `roundMoney`, the rounding remainder on the largest line (the
 * first of equals), so the lines add up to `chargedUnits` exactly. All amounts
 * are 1/10000 units.
 */
export function foldIntoItems(
  lines: readonly number[],
  chargedUnits: number,
): number[] {
  if (lines.length === 0) return [];
  const sum = lines.reduce((total, line) => total + line, 0);
  const difference = chargedUnits - sum;
  const shares = lines.map((line) =>
    sum === 0
      ? 0
      : moneyUnits(
          roundMoney(
            (difference * line) / sum / UNITS_PER_MONEY,
            SHARE_DECIMALS,
          ),
          4,
        ),
  );
  const folded = lines.map((line, index) => line + shares[index]);
  const remainder =
    chargedUnits - folded.reduce((total, line) => total + line, 0);
  let largest = 0;
  lines.forEach((line, index) => {
    if (line > lines[largest]) largest = index;
  });
  folded[largest] += remainder;
  return folded;
}

function readQuantity(text: string): number | null {
  if (text === "") return 1;
  const qty = Number(text.replace(/,/g, ""));
  return Number.isInteger(qty) && qty > 0 ? qty : null;
}

function readItem(row: ExportCsvRow): AmazonItem | "unreadable" | null {
  const name = cell(row, "item title", "title");
  if (name === "") return null;
  const qty = readQuantity(cell(row, "item quantity", "quantity"));
  const price = parseExportAmount(
    cell(row, "item price", "unit price", "purchase price per unit"),
  );
  if (qty === null || price === null) return "unreadable";
  return { name, qty, lineUnits: price * qty };
}

function groupOrders(
  rows: readonly ExportCsvRow[],
  order: ReturnType<typeof detectDayOrder>,
): AmazonOrder[] {
  const orders = new Map<string, AmazonOrder>();
  for (const row of rows) {
    const orderId = cell(row, "order id");
    if (orderId === "") continue;
    const current = orders.get(orderId) ?? {
      orderId,
      date: null,
      currency: null,
      chargedUnits: null,
      items: [],
      unreadable: false,
    };
    current.date ??= parseExportDate(cell(row, "order date"), order);
    current.currency ??= parseCurrencyCode(cell(row, "currency"));
    if (current.chargedUnits === null) {
      const charged = cell(
        row,
        "charged amount",
        "total charged",
        "total amount",
      );
      current.chargedUnits = charged === "" ? null : parseExportAmount(charged);
    }
    const item = readItem(row);
    if (item === "unreadable") current.unreadable = true;
    else if (item !== null) current.items.push(item);
    orders.set(orderId, current);
  }
  return [...orders.values()];
}

export function summary(order: AmazonOrder, currency: string): string[] {
  return [
    `Amazon order ${order.orderId}`,
    `Date: ${order.date ?? ""}`,
    `Charged: ${order.chargedUnits === null ? "" : unitsText(order.chargedUnits)} ${currency}`,
    ...order.items.map(
      (item) =>
        `${item.qty} x ${item.name}: ${unitsText(item.lineUnits)} ${currency}`,
    ),
  ];
}

/**
 * `defaultCurrency` is the currency of an export with no currency column (the
 * reporting currency of the person uploading it).
 */
export function readAmazonExport(
  text: string,
  defaultCurrency: string,
): ExportReadResult | { error: ExportReadError } {
  const table = readExportCsv(text);
  if (!hasHeaders(table, REQUIRED)) return { error: "not_recognised" };
  if (table.rows.length === 0) return { error: "empty" };
  const dayOrder = detectDayOrder(
    table.rows.map((row) => cell(row, "order date")),
  );
  const receipts: ExportReceipt[] = [];
  let unreadableRows = 0;
  for (const order of groupOrders(table.rows, dayOrder)) {
    if (order.date === null || order.unreadable) {
      unreadableRows++;
      continue;
    }
    const currency = order.currency ?? defaultCurrency;
    const charged = order.chargedUnits;
    const hold =
      charged === null || charged <= 0
        ? ({ status: "ignored", reason: "export_zero_charged" } as const)
        : order.items.length === 0
          ? ({ status: "ignored", reason: "export_no_items" } as const)
          : undefined;
    const folded =
      hold === undefined
        ? foldIntoItems(
            order.items.map((item) => item.lineUnits),
            charged as number,
          )
        : [];
    const items: ParsedReceiptItem[] = folded.map((amount, index) => ({
      name: order.items[index].name,
      qty: order.items[index].qty,
      amount,
      categoryId: null,
    }));
    receipts.push({
      source: "amazon",
      externalRef: order.orderId,
      date: order.date,
      merchant: "Amazon",
      parsed: exportReading({
        source: "amazon",
        orderId: order.orderId,
        payee: "Amazon",
        currency,
        chargedUnits: charged !== null && charged > 0 ? charged : null,
        items,
        hold,
      }),
      summary: summary(order, currency),
    });
  }
  return { receipts, ignoredRows: 0, unreadableRows };
}
