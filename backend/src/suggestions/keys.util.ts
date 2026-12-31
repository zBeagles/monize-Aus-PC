import { normalizePayeeText } from "./series.util";
import type { BillSuggestion, RuleSuggestion } from "./suggestions.types";

/**
 * A suggestion's identity, computed from what it says rather than stored: a
 * restore gives rows new ids and rewrites them inside the dismissal's JSON
 * snapshot, but not inside a string built from them.
 */
const payeeKey = (s: { payeeId: string | null; payeeName: string }): string =>
  s.payeeId ? `p:${s.payeeId}` : `t:${normalizePayeeText(s.payeeName)}`;

const sign = (amount: number): -1 | 1 => (amount < 0 ? -1 : 1);

export function billKey(
  s: Pick<
    BillSuggestion,
    "accountId" | "payeeId" | "payeeName" | "currencyCode" | "amount"
  >,
): string {
  return `bill|${s.accountId}|${payeeKey(s)}|${s.currencyCode}|${sign(s.amount)}`;
}

export function ruleKey(
  s: Pick<
    RuleSuggestion,
    | "type"
    | "accountId"
    | "payeeId"
    | "payeeName"
    | "amountSign"
    | "categoryId"
    | "linkedAccountId"
  >,
): string {
  const target =
    s.type === "transfer"
      ? `${s.accountId}|${s.linkedAccountId}`
      : `${s.categoryId}`;
  return `rule|${s.type}|${payeeKey(s)}|${s.amountSign}|${target}`;
}
