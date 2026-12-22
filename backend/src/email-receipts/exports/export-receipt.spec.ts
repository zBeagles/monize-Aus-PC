import { deriveExportUid } from "../import/imported-uid";
import {
  exportReading,
  exportReadingOf,
  exportReceiptRow,
  isExportSource,
  type ExportReceipt,
} from "./export-receipt";

const CAT = "11111111-1111-4111-8111-111111111111";

const receipt = (over: Partial<ExportReceipt> = {}): ExportReceipt => ({
  source: "paypal",
  externalRef: "PAY1",
  date: "2026-07-25",
  merchant: "Shop",
  parsed: exportReading({
    source: "paypal",
    orderId: "PAY1",
    payee: "Shop",
    currency: "AUD",
    chargedUnits: 10_000,
    items: [{ name: "Shop", qty: 1, amount: 10_000, categoryId: CAT }],
  }),
  summary: ["PayPal payment to Shop", "Transaction ID: PAY1"],
  ...over,
});

describe("export receipts", () => {
  it("judges a reading by the completeness table: complete once every item has a category", () => {
    expect(receipt().parsed).toMatchObject({
      total: 10_000,
      paid: 10_000,
      complete: true,
      reason: null,
      source: "paypal",
      currency: "AUD",
    });
    const bare = exportReading({
      source: "amazon",
      orderId: "1",
      payee: "Amazon",
      currency: "AUD",
      chargedUnits: 10_000,
      items: [{ name: "Cable", qty: 1, amount: 10_000, categoryId: null }],
    });
    expect(bare).toMatchObject({
      complete: false,
      reason: "items_uncategorized",
    });
  });

  it("never calls a held reading complete", () => {
    const held = exportReading({
      source: "paypal",
      orderId: "R1",
      payee: "Shop",
      currency: "AUD",
      chargedUnits: 10_000,
      items: [],
      hold: { status: "ignored", reason: "export_refund" },
    });
    expect(held).toMatchObject({
      complete: false,
      reason: null,
      exportHold: { status: "ignored", reason: "export_refund" },
    });
  });

  it("stores a purchase as a pending row dated at noon UTC, keyed on its source and reference", () => {
    const row = exportReceiptRow(receipt());
    expect(row).toMatchObject({
      fromDomain: "paypal.com",
      subject: "PayPal export: Shop",
      receivedAt: new Date("2026-07-25T12:00:00.000Z"),
      bodyText: "PayPal payment to Shop\nTransaction ID: PAY1",
      bodyHtml: null,
      status: "pending",
      statusReason: null,
      uid: deriveExportUid("paypal", "PAY1"),
    });
    expect(row.parsed?.source).toBe("paypal");
  });

  it("stores a held one in its state with its reason", () => {
    const row = exportReceiptRow(
      receipt({
        parsed: exportReading({
          source: "amazon",
          orderId: "1",
          payee: "Amazon",
          currency: "AUD",
          chargedUnits: null,
          items: [],
          hold: { status: "ignored", reason: "export_zero_charged" },
        }),
        source: "amazon",
      }),
    );
    expect(row).toMatchObject({
      fromDomain: "amazon.com",
      status: "ignored",
      statusReason: "export_zero_charged",
    });
  });

  it("keys the uid so a source and reference never collide with another", () => {
    expect(deriveExportUid("paypal", " PAY1 ")).toBe(
      deriveExportUid("paypal", "pay1"),
    );
    expect(deriveExportUid("paypal", "PAY1")).not.toBe(
      deriveExportUid("amazon", "PAY1"),
    );
    expect(BigInt(deriveExportUid("amazon", "1"))).toBeLessThan(1n << 63n);
  });

  it("tells an export reading from an email's", () => {
    expect(isExportSource("amazon")).toBe(true);
    expect(isExportSource("schema_org")).toBe(false);
    expect(exportReadingOf(null)).toBeNull();
    expect(exportReadingOf({ source: "schema_org" })).toBeNull();
    expect(exportReadingOf({ source: "paypal" })).toEqual({ source: "paypal" });
  });
});
