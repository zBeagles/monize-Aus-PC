import type { FrequencyType } from "../common/recurrence";

export const SUGGESTION_KINDS = ["bill", "rule"] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

/** How long a dismissed suggestion stays listed and is not offered again. */
export const DISMISSAL_YEARS = 3;

/** One transaction of the history the detectors read. */
export interface HistoryRow {
  id: string;
  accountId: string;
  accountName: string;
  payeeId: string | null;
  payeeName: string | null;
  payeeDefaultCategoryId: string | null;
  categoryId: string | null;
  currencyCode: string;
  date: string;
  /** Signed, in the account currency. */
  amount: number;
  isTransfer: boolean;
  /** For a transfer leg, the account on the other side. */
  linkedAccountId: string | null;
  linkedAccountName: string | null;
}

export interface SuggestionSample {
  date: string;
  amount: number;
}

export interface BillSuggestion {
  key: string;
  accountId: string;
  accountName: string;
  payeeId: string | null;
  payeeName: string;
  categoryId: string | null;
  categoryName: string | null;
  currencyCode: string;
  /** The latest amount, signed: negative is a bill, positive a deposit. */
  amount: number;
  amountVaries: boolean;
  frequency: FrequencyType;
  nextDueDate: string;
  occurrences: number;
  lastDate: string;
  samples: SuggestionSample[];
}

/**
 * `category`: set a category on matching new rows. `transfer`: turn matching
 * new rows into a transfer. `payee-category`: the payee has no default
 * category, which is the existing way to do the same job.
 */
export type RuleSuggestionType = "category" | "transfer" | "payee-category";

export interface RuleSuggestion {
  key: string;
  type: RuleSuggestionType;
  payeeId: string | null;
  payeeName: string;
  /** The text a rule matches the start of; null when it matches the payee id. */
  matchText: string | null;
  categoryId: string | null;
  categoryName: string | null;
  accountId: string | null;
  accountName: string | null;
  /** The other account of a transfer; `amountSign` says which way money goes. */
  linkedAccountId: string | null;
  linkedAccountName: string | null;
  amountSign: -1 | 1;
  occurrences: number;
  samples: (SuggestionSample & { currencyCode: string })[];
}

export interface DismissedSuggestion<T> {
  id: string;
  dismissedAt: string;
  expiresAt: string;
  suggestion: T;
}

export interface SuggestionList<T> {
  suggestions: T[];
  dismissed: DismissedSuggestion<T>[];
}
