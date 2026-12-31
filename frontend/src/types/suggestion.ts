import type { FrequencyType } from '@/types/scheduled-transaction';

export type SuggestionKind = 'bill' | 'rule';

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

export interface RuleSuggestion {
  key: string;
  type: 'category' | 'transfer' | 'payee-category';
  payeeId: string | null;
  payeeName: string;
  matchText: string | null;
  categoryId: string | null;
  categoryName: string | null;
  accountId: string | null;
  accountName: string | null;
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
