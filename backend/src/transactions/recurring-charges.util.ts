import { classifyCadence } from "../common/cadence.util";

/**
 * Shared recurring-charge detection used by the AI insights and forecast
 * aggregators. The actual query lives on `TransactionAnalyticsService` so both
 * surfaces return the same shape; this file holds the reusable type and the
 * frequency classifier.
 */

export interface RecurringCharge {
  payeeName: string;
  // Id of the linked payee record, or null for free-text payee names (e.g.
  // imported rows). Lets AI surfaces deep-link a recurring charge back to its
  // payee; a null id is rendered as plain text instead of a link.
  payeeId: string | null;
  /**
   * The currency every figure below is in: a charge is detected per currency,
   * so a payee billed in two currencies is two charges, never one series of
   * amounts in mixed units (issue #2155).
   */
  currencyCode: string;
  amounts: number[];
  dates: string[];
  frequency: string;
  currentAmount: number;
  previousAmount: number;
  categoryName: string | null;
  categoryId: string | null;
  /**
   * Present only when the caller named a reporting currency: the latest and
   * the previous occurrence converted into it, each at its own settled rate
   * where that reaches the currency (INV-FX-002), else the market rate on its
   * own date (INV-FX-001). `null` when that occurrence has no admissible rate,
   * never the native amount.
   */
  converted?: RecurringChargeConversion;
}

export interface RecurringChargeConversion {
  currency: string;
  currentAmount: number | null;
  previousAmount: number | null;
}

/**
 * The cadence vocabulary the AI insights and account views read, over the
 * shared `classifyCadence`. Three occurrences are required here.
 */
export function detectFrequency(dates: string[]): string {
  if (dates.length < 3) return "irregular";
  switch (classifyCadence(dates)) {
    case "WEEKLY":
      return "weekly";
    case "BIWEEKLY":
    case "SEMIMONTHLY":
      return "biweekly";
    case "MONTHLY":
    case "EVERY4WEEKS":
      return "monthly";
    case "QUARTERLY":
      return "quarterly";
    case "YEARLY":
      return "yearly";
    default:
      return "irregular";
  }
}
