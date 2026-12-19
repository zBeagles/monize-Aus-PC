import { foldIntoItems, readAmazonExport } from "./amazon-export";
import type { ExportReadResult } from "./export-receipt";

/** Synthetic rows shaped like an Amazon order history export; no recipient details. */
const HEADER =
  "Order ID,Order Date,Total Amount,Currency,Total Savings,Status,Item Title,Item ASIN,Item Quantity,Item Price,Item Discount,Promotions,Item URL,Details URL,Recipient Name,Recipient Street,Recipient City / Postal,Recipient Country,Charged Amount,Gift Card Amount";

const row = (fields: Record<string, string>): string =>
  [
    fields.id,
    fields.date ?? "",
    fields.total ?? "",
    fields.currency ?? "",
    "",
    "",
    fields.title ?? "",
    "",
    fields.qty ?? "",
    fields.price ?? "",
    "",
    "",
    "",
    "",
    "Recipient",
    "Street",
    "City",
    "Country",
    fields.charged ?? "",
    "0",
  ]
    .map((field) => `"${field}"`)
    .join(",");

const CSV = [
  HEADER,
  // Three of one item with a 2.52 discount: 50.37 - 2.52 = 47.85.
  row({
    id: "111-1",
    date: "2026-01-07",
    total: "47.85",
    currency: "AUD",
    title: "Thermometer",
    qty: "3",
    price: "16.79",
    charged: "47.85",
  }),
  // Two items on two rows; the order fields only on the first.
  row({
    id: "111-2",
    date: "2025-12-18",
    total: "74.06",
    currency: "AUD",
    title: "Bike lock",
    qty: "1",
    price: "23.99",
    charged: "74.06",
  }),
  row({
    id: "111-2",
    total: "74.06",
    currency: "AUD",
    title: "Hygrometer",
    qty: "3",
    price: "17.99",
  }),
  // Nothing charged (a gift card paid it).
  row({
    id: "111-3",
    date: "2025-12-26",
    total: "0",
    currency: "AUD",
    title: "Tablets",
    qty: "4",
    price: "3.95",
    charged: "0",
  }),
  // A digital order with no item rows.
  row({ id: "D01-4", date: "2025-12-17", total: "4.99", charged: "4.99" }),
].join("\n");

const read = (text: string): ExportReadResult => {
  const result = readAmazonExport(text, "AUD");
  if ("error" in result) throw new Error(result.error);
  return result;
};

describe("foldIntoItems", () => {
  it("adds up to the charged amount exactly", () => {
    const folded = foldIntoItems([239_900, 539_700], 740_600);
    expect(folded.reduce((a, b) => a + b, 0)).toBe(740_600);
  });

  it("shares the difference in proportion, to the cent, the remainder on the largest line", () => {
    // 10.00 + 20.00 = 30.00, charged 31.00: shares 0.33 and 0.67.
    expect(foldIntoItems([100_000, 200_000], 310_000)).toEqual([
      103_300, 206_700,
    ]);
    // Charged 31.01: 0.3367 -> 0.34, 0.6733 -> 0.67, total 31.01.
    expect(foldIntoItems([100_000, 200_000], 310_100)).toEqual([
      103_400, 206_700,
    ]);
    // Three equal lines and a cent to share: the first of the largest takes it.
    expect(foldIntoItems([10_000, 10_000, 10_000], 30_100)).toEqual([
      10_100, 10_000, 10_000,
    ]);
  });

  it("folds a discount (a charged amount below the lines) the same way", () => {
    expect(foldIntoItems([503_700], 478_500)).toEqual([478_500]);
  });

  it("returns no lines for no items", () => {
    expect(foldIntoItems([], 100)).toEqual([]);
  });
});

describe("readAmazonExport", () => {
  const result = read(CSV);
  const byRef = (ref: string) =>
    result.receipts.find((receipt) => receipt.externalRef === ref);

  it("makes one receipt per order", () => {
    expect(result.receipts.map((receipt) => receipt.externalRef)).toEqual([
      "111-1",
      "111-2",
      "111-3",
      "D01-4",
    ]);
  });

  it("reads one line per item, the quantity times the unit price, folded to the charged amount", () => {
    expect(byRef("111-1")?.parsed).toMatchObject({
      source: "amazon",
      orderId: "111-1",
      currency: "AUD",
      total: 478_500,
      paid: 478_500,
      items: [{ name: "Thermometer", qty: 3, amount: 478_500 }],
      reason: "items_uncategorized",
    });
    const items = byRef("111-2")?.parsed.items ?? [];
    expect(items.map((item) => [item.name, item.qty])).toEqual([
      ["Bike lock", 1],
      ["Hygrometer", 3],
    ]);
    // 23.99 + 53.97 = 77.96 is 3.90 above 74.06: shares 1.20 and 2.70.
    expect(items.map((item) => item.amount)).toEqual([227_900, 512_700]);
    expect(byRef("111-2")?.date).toBe("2025-12-18");
  });

  it("lists an order with nothing charged, and one with no items, as skipped", () => {
    expect(byRef("111-3")?.parsed.exportHold).toEqual({
      status: "ignored",
      reason: "export_zero_charged",
    });
    expect(byRef("D01-4")?.parsed.exportHold).toEqual({
      status: "ignored",
      reason: "export_no_items",
    });
  });

  it("never reads a recipient's name or address", () => {
    const text = JSON.stringify(result.receipts);
    expect(text).not.toContain("Recipient");
    expect(text).not.toContain("Street");
  });

  it("uses the person's currency when the file has no currency column", () => {
    const noCurrency = readAmazonExport(
      "Order ID,Order Date,Item Title,Item Quantity,Item Price,Charged Amount\n9,2026-02-01,Cable,1,5.00,5.00",
      "NZD",
    );
    expect(noCurrency).toMatchObject({
      receipts: [{ parsed: { currency: "NZD", paid: 50_000 } }],
    });
  });

  it("counts an order whose date or item price cannot be read", () => {
    const bad = read(
      "Order ID,Order Date,Item Title,Item Quantity,Item Price,Charged Amount\n1,not a date,Cable,1,5.00,5.00\n2,2026-02-01,Cable,1,five,5.00",
    );
    expect(bad).toMatchObject({ receipts: [], unreadableRows: 2 });
  });

  it("refuses a file that is not an Amazon order export, and an empty one", () => {
    expect(readAmazonExport('"Date","Name"\n"1","x"', "AUD")).toEqual({
      error: "not_recognised",
    });
    expect(readAmazonExport(HEADER, "AUD")).toEqual({ error: "empty" });
  });
});
