import { readPaypalExport } from "./paypal-export";
import type { ExportReadResult } from "./export-receipt";

const HEADER =
  '\uFEFF"Date","Time","Time zone","Name","Type","Status","Currency","Amount","Fees","Total","Exchange Rate","Receipt ID","Balance","Transaction ID","Item Title"';

const line = (fields: string[]): string =>
  fields.map((field) => `"${field}"`).join(",");

/** Synthetic rows shaped like an Australian PayPal activity download. */
const ROWS = [
  // A subscription paid from the bank: the funding row is still pending.
  [
    "09/06/2026",
    "21:36:07",
    "AEST",
    "Apple Services",
    "Pre-approved Payment Bill User Payment",
    "Completed",
    "AUD",
    "-29.99",
    "0.00",
    "-29.99",
    "",
    "",
    "-29.99",
    "PAY0000000000001",
    "",
  ],
  [
    "09/06/2026",
    "21:36:07",
    "AEST",
    "",
    "Transfer to PayPal account",
    "Pending",
    "AUD",
    "29.99",
    "0.00",
    "29.99",
    "",
    "",
    "0.00",
    "FUND000000000001",
    "",
  ],
  // A card payment.
  [
    "25/07/2026",
    "20:43:32",
    "AEST",
    "www.steampowered.com",
    "Pre-approved Payment Bill User Payment",
    "Completed",
    "AUD",
    "-30.57",
    "0.00",
    "-30.57",
    "",
    "",
    "-30.57",
    "PAY0000000000002",
    "",
  ],
  [
    "25/07/2026",
    "20:43:32",
    "AEST",
    "",
    "General Credit Card Deposit",
    "Completed",
    "AUD",
    "30.57",
    "0.00",
    "30.57",
    "",
    "",
    "0.00",
    "FUND000000000002",
    "",
  ],
  // An authorisation the completed payment repeats, then the payment.
  [
    "09/08/2026",
    "14:32:21",
    "AEST",
    "eBay Commerce Australia Pty Ltd",
    "General Authorisation",
    "Pending",
    "AUD",
    "-13.99",
    "0.00",
    "-13.99",
    "",
    "",
    "0.00",
    "AUTH000000000001",
    "",
  ],
  [
    "09/08/2026",
    "14:32:26",
    "AEST",
    "eBay Commerce Australia Pty Ltd",
    "Express Checkout Payment",
    "Completed",
    "AUD",
    "-13.99",
    "0.00",
    "-13.99",
    "",
    "",
    "-13.99",
    "PAY0000000000003",
    "Phone case",
  ],
  [
    "09/08/2026",
    "14:32:26",
    "AEST",
    "",
    "General Credit Card Deposit",
    "Completed",
    "AUD",
    "13.99",
    "0.00",
    "13.99",
    "",
    "",
    "0.00",
    "FUND000000000003",
    "",
  ],
  [
    "09/08/2026",
    "14:32:21",
    "AEST",
    "eBay Commerce Australia Pty Ltd",
    "General Authorisation",
    "Completed",
    "AUD",
    "-13.99",
    "0.00",
    "-13.99",
    "",
    "",
    "0.00",
    "AUTH000000000002",
    "",
  ],
  // A payment in US dollars, converted from Australian dollars the card paid.
  [
    "14/08/2026",
    "08:00:00",
    "AEST",
    "Example US Shop",
    "Express Checkout Payment",
    "Completed",
    "USD",
    "-10.00",
    "0.00",
    "-10.00",
    "",
    "",
    "-10.00",
    "PAY0000000000004",
    "",
  ],
  [
    "14/08/2026",
    "08:00:00",
    "AEST",
    "",
    "General Currency Conversion",
    "Completed",
    "USD",
    "10.00",
    "0.00",
    "10.00",
    "0.6500",
    "",
    "0.00",
    "CONV000000000001",
    "",
  ],
  [
    "14/08/2026",
    "08:00:00",
    "AEST",
    "",
    "General Currency Conversion",
    "Completed",
    "AUD",
    "-15.38",
    "0.00",
    "-15.38",
    "1.5385",
    "",
    "0.00",
    "CONV000000000002",
    "",
  ],
  // A payment in euros whose bank amount the file does not give.
  [
    "20/08/2026",
    "09:00:00",
    "AEST",
    "Example EU Shop",
    "Express Checkout Payment",
    "Completed",
    "EUR",
    "-5.00",
    "0.00",
    "-5.00",
    "1.6400",
    "",
    "-5.00",
    "PAY0000000000005",
    "",
  ],
  // A refund.
  [
    "22/08/2026",
    "10:00:00",
    "AEST",
    "Example US Shop",
    "Payment Refund",
    "Completed",
    "AUD",
    "15.38",
    "0.00",
    "15.38",
    "",
    "",
    "15.38",
    "REF0000000000001",
    "",
  ],
];

const csv = (rows: string[][] = ROWS, header = HEADER): string =>
  [header, ...rows.map(line)].join("\r\n");

const read = (text: string): ExportReadResult => {
  const result = readPaypalExport(text);
  if ("error" in result) throw new Error(result.error);
  return result;
};

describe("readPaypalExport", () => {
  const result = read(csv());
  const byRef = (ref: string) =>
    result.receipts.find((receipt) => receipt.externalRef === ref);

  it("makes one receipt per completed payment, never one for a funding or authorisation row", () => {
    expect(result.receipts.map((receipt) => receipt.externalRef)).toEqual([
      "PAY0000000000001",
      "PAY0000000000002",
      "PAY0000000000003",
      "PAY0000000000004",
      "PAY0000000000005",
      "REF0000000000001",
    ]);
    expect(result.unreadableRows).toBe(0);
    expect(result.ignoredRows).toBe(7);
  });

  it("reads a day-first date and matches on the funding row's amount", () => {
    expect(byRef("PAY0000000000002")).toMatchObject({
      date: "2026-07-25",
      merchant: "www.steampowered.com",
      parsed: {
        source: "paypal",
        orderId: "PAY0000000000002",
        payee: "www.steampowered.com",
        currency: "AUD",
        total: 305_700,
        paid: 305_700,
        items: [{ name: "www.steampowered.com", qty: 1, amount: 305_700 }],
        complete: false,
        reason: "items_uncategorized",
      },
    });
  });

  it("uses a pending funding row: it is still the amount that reaches the bank", () => {
    expect(byRef("PAY0000000000001")?.parsed.paid).toBe(299_900);
  });

  it("names the item by its title when the row has one", () => {
    expect(byRef("PAY0000000000003")?.parsed.items[0].name).toBe("Phone case");
  });

  it("names the item by the merchant when the title is only an order number", () => {
    const ebay = read(
      csv([[...ROWS[5].slice(0, 14), "Order number: 20-11111-22222"], ROWS[6]]),
    );
    expect(ebay.receipts[0].parsed.items[0].name).toBe(
      "eBay Commerce Australia Pty Ltd",
    );
    expect(ebay.receipts[0].summary).toContain(
      "Item: Order number: 20-11111-22222",
    );
  });

  it("matches a foreign payment on the converted amount in the funding currency", () => {
    expect(byRef("PAY0000000000004")?.parsed).toMatchObject({
      currency: "AUD",
      paid: 153_800,
    });
    expect(byRef("PAY0000000000004")?.summary).toContain(
      "Charged to the bank or card: 15.38 AUD",
    );
  });

  it("lists a foreign payment with no bank amount as unmatched, saying why", () => {
    expect(byRef("PAY0000000000005")?.parsed).toMatchObject({
      paid: null,
      items: [],
      exportHold: { status: "unmatched", reason: "export_fx_missing" },
    });
  });

  it("lists a refund and never proposes it", () => {
    expect(byRef("REF0000000000001")?.parsed).toMatchObject({
      items: [],
      exportHold: { status: "ignored", reason: "export_refund" },
    });
  });

  it("reads a month-first file when a second date part is above 12", () => {
    const us = read(
      csv([
        [
          "07/25/2026",
          "20:43:32",
          "PDT",
          "Shop",
          "Express Checkout Payment",
          "Completed",
          "USD",
          "-1.00",
          "0.00",
          "-1.00",
          "",
          "",
          "-1.00",
          "PAYUS",
          "",
        ],
      ]),
    );
    expect(us.receipts[0].date).toBe("2026-07-25");
  });

  it("accepts the Gross column some layouts use for the amount", () => {
    const gross = read(
      csv(
        [
          [
            "25/07/2026",
            "20:43:32",
            "AEST",
            "Shop",
            "Express Checkout Payment",
            "Completed",
            "AUD",
            "-1,234.50",
            "PAYG",
            "",
          ],
        ],
        '"Date","Time","Time Zone","Name","Type","Status","Currency","Gross","Transaction ID","Item Title"',
      ),
    );
    expect(gross.receipts[0].parsed.paid).toBe(12_345_000);
  });

  it("counts a row with an unreadable date or amount", () => {
    const bad = read(
      csv([
        [
          "31/02/2026",
          "1",
          "AEST",
          "Shop",
          "Payment",
          "Completed",
          "AUD",
          "-1.00",
          "",
          "",
          "",
          "",
          "",
          "PAYX",
          "",
        ],
        [
          "01/02/2026",
          "1",
          "AEST",
          "Shop",
          "Payment",
          "Completed",
          "AUD",
          "abc",
          "",
          "",
          "",
          "",
          "",
          "PAYY",
          "",
        ],
      ]),
    );
    expect(bad).toMatchObject({ receipts: [], unreadableRows: 2 });
  });

  it("reads a repeated transaction ID once", () => {
    const twice = read(csv([ROWS[2], ROWS[3], ROWS[2]]));
    expect(twice.receipts).toHaveLength(1);
  });

  it("refuses a file that is not a PayPal activity export, and an empty one", () => {
    expect(readPaypalExport("Order ID,Order Date\n1,2026-01-01")).toEqual({
      error: "not_recognised",
    });
    expect(readPaypalExport(HEADER)).toEqual({ error: "empty" });
  });
});
