import type { ResolvedMatchConfig } from "../parsing/receipt-match-config";
import { DEFAULT_REFERENCE_IN } from "../parsing/receipt-match-config";

/**
 * How an export receipt is matched (spec paypal-amazon-receipts.md sections 2
 * and 4): the exact amount in a window of 3 days either side of the export
 * row's date. No payee or order-number strategy: a bank line names
 * `PAYPAL *MERCHANT` or `AMAZON AU`, not what the export calls the seller.
 */
export const EXPORT_MATCH_DAYS = 3;

export const EXPORT_MATCH_CONFIG: ResolvedMatchConfig = {
  by: ["amount_date"],
  referenceIn: DEFAULT_REFERENCE_IN,
  daysBefore: EXPORT_MATCH_DAYS,
  daysAfter: EXPORT_MATCH_DAYS,
  toleranceUnits: 0,
};
