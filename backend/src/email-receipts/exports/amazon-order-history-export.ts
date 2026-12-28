import type { ParsedReceiptItem } from "../parsing/receipt-parser.types";
import {
  cell,
  detectDayOrder,
  hasHeaders,
  parseCurrencyCode,
  parseExportAmount,
  parseExportDate,
  readExportCsv,
  type ExportCsvRow,
} from "./export-csv";
import { foldIntoItems, summary, type AmazonOrder } from "./amazon-export";
import {
  exportReading,
  type ExportReadError,
  type ExportReadResult,
  type ExportReceipt,
} from "./export-receipt";

/**
 * Amazon's own order history export (`Order ID`, `Product Name`, `Total
 * Amount`, `Shipment Item Subtotal`, ...), as receipts. Pure.
 *
 * This is the file Amazon produces, not the Chrome plugin's (`amazon-export`).
 * The file has one row per item. `Total Amount` is the item's total with its
 * tax and shipping. `Shipment Item Subtotal` repeats on every row of its
 * shipment and covers the whole shipment, so the amount an order was charged
 * is the sum over its distinct shipments of subtotal plus subtotal tax plus
 * shipping charge, less discounts. A shipment is identified by its carrier and
 * ship date. A row with no readable total or quantity (a cancelled line, a
 * zero-quantity line, "Not Available") is not an item and is counted as
 * ignored. Currency is read per row; an order takes the currency of its first
 * readable row. Shipping and billing addresses, gift fields and serial numbers
 * are never read.
 */

const REQUIRED = [
  "order id",
  "order date",
  "product name",
  "total amount",
  "shipment item subtotal",
];

function readQuantity(text: string): number | null {
  if (text === "" || text.toLowerCase() === "not available") return null;
  const qty = Number(text.replace(/,/g, ""));
  return Number.isInteger(qty) && qty > 0 ? qty : null;
}

/** Shipment money in units; "Not Available" and blanks read as zero. */
function moneyOrZero(text: string): number {
  return parseExportAmount(text) ?? 0;
}

interface Shipment {
  key: string;
  subtotalUnits: number | null;
  taxUnits: number;
  shippingUnits: number;
  discountUnits: number;
}

function shipmentOf(row: ExportCsvRow): Shipment {
  return {
    key: `${cell(row, "carrier name & tracking number")}|${cell(row, "ship date")}`,
    subtotalUnits: parseExportAmount(cell(row, "shipment item subtotal")),
    taxUnits: moneyOrZero(cell(row, "shipment item subtotal tax")),
    shippingUnits: moneyOrZero(cell(row, "shipping charge")),
    discountUnits: moneyOrZero(cell(row, "total discounts")),
  };
}

/**
 * The amount charged for an order: each distinct shipment once, its subtotal
 * plus tax plus shipping less discounts. Null when no shipment has a readable
 * subtotal.
 */
function chargedFor(shipments: readonly Shipment[]): number | null {
  const distinct = new Map<string, Shipment>();
  for (const shipment of shipments) {
    if (shipment.subtotalUnits === null) continue;
    if (!distinct.has(shipment.key)) distinct.set(shipment.key, shipment);
  }
  if (distinct.size === 0) return null;
  let total = 0;
  for (const s of distinct.values()) {
    total +=
      (s.subtotalUnits ?? 0) + s.taxUnits + s.shippingUnits - s.discountUnits;
  }
  return total;
}

interface GroupedOrders {
  orders: AmazonOrder[];
  ignoredRows: number;
}

function groupOrders(
  rows: readonly ExportCsvRow[],
  dayOrder: ReturnType<typeof detectDayOrder>,
): GroupedOrders {
  const orders = new Map<string, AmazonOrder>();
  const shipments = new Map<string, Shipment[]>();
  let ignoredRows = 0;
  for (const row of rows) {
    const orderId = cell(row, "order id");
    const totalUnits = parseExportAmount(cell(row, "total amount"));
    const qty = readQuantity(cell(row, "original quantity"));
    const name = cell(row, "product name");
    if (orderId === "" || totalUnits === null || qty === null || name === "") {
      ignoredRows++;
      continue;
    }
    const current: AmazonOrder = orders.get(orderId) ?? {
      orderId,
      date: null,
      currency: null,
      chargedUnits: null,
      items: [],
      unreadable: false,
    };
    current.date ??= parseExportDate(cell(row, "order date"), dayOrder);
    current.currency ??= parseCurrencyCode(cell(row, "currency"));
    current.items.push({ name, qty, lineUnits: totalUnits });
    orders.set(orderId, current);
    shipments.set(orderId, [
      ...(shipments.get(orderId) ?? []),
      shipmentOf(row),
    ]);
  }
  for (const [orderId, order] of orders) {
    order.chargedUnits = chargedFor(shipments.get(orderId) ?? []);
  }
  return { orders: [...orders.values()], ignoredRows };
}

/**
 * `defaultCurrency` is the currency of an order whose rows carry none (the
 * reporting currency of the person uploading it).
 */
export function readAmazonOrderHistoryExport(
  text: string,
  defaultCurrency: string,
): ExportReadResult | { error: ExportReadError } {
  const table = readExportCsv(text);
  if (!hasHeaders(table, REQUIRED)) return { error: "not_recognised" };
  if (table.rows.length === 0) return { error: "empty" };
  const dayOrder = detectDayOrder(
    table.rows.map((row) => cell(row, "order date")),
  );
  const grouped = groupOrders(table.rows, dayOrder);
  const receipts: ExportReceipt[] = [];
  let unreadableRows = 0;
  for (const order of grouped.orders) {
    if (order.date === null) {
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
  return {
    receipts,
    ignoredRows: grouped.ignoredRows,
    unreadableRows,
  };
}
