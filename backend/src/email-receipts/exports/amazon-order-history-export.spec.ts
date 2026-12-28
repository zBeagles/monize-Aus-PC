import { readAmazonExport } from "./amazon-export";
import { readAmazonOrderHistoryExport } from "./amazon-order-history-export";

const HEADER = [
  "Order ID",
  "Order Date",
  "Product Name",
  "Original Quantity",
  "Unit Price",
  "Unit Price Tax",
  "Total Amount",
  "Shipment Item Subtotal",
  "Shipment Item Subtotal Tax",
  "Shipping Charge",
  "Total Discounts",
  "Carrier Name & Tracking Number",
  "Ship Date",
  "Currency",
  "Order Status",
  "Shipping Address",
].join(",");

// Two items in one shipment: subtotal 14.26 + tax 1.73 + shipping 2.75 = 18.74.
// A cancelled line with "Not Available" values, and a zero-quantity line.
const ORDER_HISTORY = [
  HEADER,
  '111-1111111-1111111,2026-04-02T05:30:40Z,Example Book,1,10.00,0,10.00,14.26,1.73,2.75,0,CARRIER(ABC123),2026-04-03T01:00:00Z,AUD,Closed,"1 Example Street, Nowhere"',
  '111-1111111-1111111,2026-04-02T05:30:40Z,Example Pen,1,7.99,0.75,8.74,14.26,1.73,2.75,0,CARRIER(ABC123),2026-04-03T01:00:00Z,AUD,Closed,"1 Example Street, Nowhere"',
  '111-1111111-1111111,2026-04-02T05:30:40Z,Cancelled Thing,0,Not Available,Not Available,Not Available,Not Available,Not Available,Not Available,Not Available,Not Available,Not Available,Not Available,Cancelled,"1 Example Street, Nowhere"',
  '222-2222222-2222222,2026-05-01T10:00:00Z,Example Mug,1,12.50,0,12.50,12.50,0,0,0,Not Available,Not Available,GBP,Closed,"2 Sample Road, Elsewhere"',
].join("\n");

describe("readAmazonOrderHistoryExport", () => {
  it("reads one receipt per order, charged once per shipment", () => {
    const read = readAmazonOrderHistoryExport(ORDER_HISTORY, "AUD");
    if ("error" in read) throw new Error(read.error);
    expect(read.receipts).toHaveLength(2);
    const first = read.receipts[0];
    expect(first.externalRef).toBe("111-1111111-1111111");
    expect(first.date).toBe("2026-04-02");
    expect(first.parsed.total).toBe(187400);
    expect(first.parsed.items.map((item) => item.amount)).toEqual([
      100000, 87400,
    ]);
    expect(read.ignoredRows).toBe(1);
  });

  it("takes each order's own currency from its rows", () => {
    const read = readAmazonOrderHistoryExport(ORDER_HISTORY, "AUD");
    if ("error" in read) throw new Error(read.error);
    expect(read.receipts[0].parsed.currency).toBe("AUD");
    expect(read.receipts[1].parsed.currency).toBe("GBP");
    expect(read.receipts[1].parsed.total).toBe(125000);
  });

  it("does not count a shipment twice when its subtotal repeats on each row", () => {
    const read = readAmazonOrderHistoryExport(ORDER_HISTORY, "AUD");
    if ("error" in read) throw new Error(read.error);
    expect(read.receipts[0].parsed.total).not.toBe(2 * 187400);
  });

  it("is not recognised as the Chrome plugin's file, and the Chrome reader is not confused by this one", () => {
    expect(readAmazonExport(ORDER_HISTORY, "AUD")).toEqual({
      error: "not_recognised",
    });
  });

  it("refuses a file without the order history headers", () => {
    expect(
      readAmazonOrderHistoryExport("Order ID,Order Date\n1,2026-01-01", "AUD"),
    ).toEqual({
      error: "not_recognised",
    });
  });
});
