import { ruleConditionMatches } from "../transaction-rules/rule-effects";
import { buildRuleFacts } from "../transaction-rules/rule-facts";
import type { PlannableRule } from "../transaction-rules/rule-effects";
import {
  commonStartText,
  groupBy,
  mostCommon,
  payeeKeyOf,
} from "./series.util";
import { ruleKey } from "./keys.util";
import type { HistoryRow, RuleSuggestion } from "./suggestions.types";

/** An enabled rule, with what it can do that a suggestion would repeat. */
export type CoveringRule = Pick<
  PlannableRule,
  "condition" | "activeFrom" | "activeTo"
> & { actionTypes: readonly string[] };

const MIN_OCCURRENCES = 3;
const MIN_SHARE = 0.9;
const SAMPLE_COUNT = 5;

const CATEGORY_ACTIONS = ["set_category", "split", "convert_to_transfer"];
const TRANSFER_ACTIONS = ["convert_to_transfer"];

/** The label the app itself writes on a transfer, which no import carries. */
const APP_TRANSFER_TEXT = /^transfer (to|from)\b/i;

/** Would an existing rule already act on a new row shaped like this one? */
function isCovered(
  row: HistoryRow,
  rules: readonly CoveringRule[],
  actions: readonly string[],
): boolean {
  const facts = buildRuleFacts({
    accountId: row.accountId,
    currencyCode: row.currencyCode,
    amount: row.amount,
    isTransfer: false,
    payeeId: row.payeeId,
    payeeText: row.payeeName,
    categoryId: null,
    description: null,
    tagIds: [],
    hasSplits: false,
    transactionDate: row.date,
  });
  return rules.some(
    (rule) =>
      rule.actionTypes.some((a) => actions.includes(a)) &&
      ruleConditionMatches(rule, facts),
  );
}

const samplesOf = (rows: readonly HistoryRow[]) =>
  [...rows]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-SAMPLE_COUNT)
    .map((r) => ({
      date: r.date,
      amount: r.amount,
      currencyCode: r.currencyCode,
    }));

/** How a rule names these rows: the payee record, or the text they start with. */
function matcherFor(
  rows: readonly HistoryRow[],
): { payeeId: string | null; matchText: string | null } | null {
  if (rows[0].payeeId) return { payeeId: rows[0].payeeId, matchText: null };
  const texts = rows.map((r) => r.payeeName ?? "");
  const matchText = commonStartText(texts);
  return matchText ? { payeeId: null, matchText } : null;
}

/**
 * Rules worth offering from how rows were already filed. Pure. A group needs
 * three rows with at least 90% agreeing.
 */
export function detectRules(
  rows: readonly HistoryRow[],
  rules: readonly CoveringRule[],
  categoryNames: ReadonlyMap<string, string>,
): RuleSuggestion[] {
  const found: RuleSuggestion[] = [];

  // Transfers: per account, payee and direction, mostly the same other side.
  const byAccount = groupBy(rows, (r) => {
    const payee = payeeKeyOf(r);
    if (payee === null || r.amount === 0) return null;
    return `${r.accountId}|${payee}|${r.amount < 0 ? -1 : 1}`;
  });
  for (const members of byAccount.values()) {
    const target = mostCommon(
      members.map((r) => (r.isTransfer ? r.linkedAccountId : null)),
    );
    if (!target || target.count < MIN_OCCURRENCES) continue;
    if (target.count / members.length < MIN_SHARE) continue;
    const matching = members.filter((r) => r.linkedAccountId === target.value);
    const sample = matching[0];
    if (APP_TRANSFER_TEXT.test(sample.payeeName ?? "")) continue;
    const matcher = matcherFor(matching);
    if (!matcher || isCovered(sample, rules, TRANSFER_ACTIONS)) continue;
    const fields = {
      type: "transfer" as const,
      payeeId: matcher.payeeId,
      payeeName: sample.payeeName ?? "",
      accountId: sample.accountId,
      linkedAccountId: target.value,
      categoryId: null,
      amountSign: (sample.amount < 0 ? -1 : 1) as -1 | 1,
    };
    found.push({
      key: ruleKey(fields),
      type: "transfer",
      ...matcher,
      payeeName: sample.payeeName ?? "",
      categoryId: null,
      categoryName: null,
      accountId: sample.accountId,
      accountName: sample.accountName,
      linkedAccountId: target.value,
      linkedAccountName: sample.linkedAccountName,
      amountSign: sample.amount < 0 ? -1 : 1,
      occurrences: matching.length,
      samples: samplesOf(matching),
    });
  }

  // Categories: per payee and direction across accounts.
  const byPayee = groupBy(
    rows.filter((r) => !r.isTransfer && r.amount !== 0),
    (r) => {
      const payee = payeeKeyOf(r);
      return payee === null ? null : `${payee}|${r.amount < 0 ? -1 : 1}`;
    },
  );
  for (const members of byPayee.values()) {
    const category = mostCommon(members.map((r) => r.categoryId));
    if (!category || category.count < MIN_OCCURRENCES) continue;
    if (category.count / members.length < MIN_SHARE) continue;
    const matching = members.filter((r) => r.categoryId === category.value);
    const sample = matching[0];
    const categoryName = categoryNames.get(category.value);
    if (!categoryName || sample.payeeDefaultCategoryId) continue;
    const matcher = matcherFor(matching);
    if (!matcher || isCovered(sample, rules, CATEGORY_ACTIONS)) continue;
    const type = matcher.payeeId ? "payee-category" : "category";
    const fields = {
      type: type as "category" | "payee-category",
      payeeId: matcher.payeeId,
      payeeName: sample.payeeName ?? "",
      accountId: null,
      linkedAccountId: null,
      categoryId: category.value,
      amountSign: (sample.amount < 0 ? -1 : 1) as -1 | 1,
    };
    found.push({
      key: ruleKey(fields),
      type,
      ...matcher,
      payeeName: sample.payeeName ?? "",
      categoryId: category.value,
      categoryName,
      accountId: null,
      accountName: null,
      linkedAccountId: null,
      linkedAccountName: null,
      amountSign: sample.amount < 0 ? -1 : 1,
      occurrences: matching.length,
      samples: samplesOf(matching),
    });
  }

  return found.sort(
    (a, b) => b.occurrences - a.occurrences || a.key.localeCompare(b.key),
  );
}
