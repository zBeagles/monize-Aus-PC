import apiClient from './api';
import type {
  BillSuggestion,
  RuleSuggestion,
  SuggestionKind,
  SuggestionList,
} from '@/types/suggestion';

/** Suggestions change with every transaction, so none of these reads is cached. */
export const suggestionsApi = {
  getBills: async (): Promise<SuggestionList<BillSuggestion>> => {
    const response = await apiClient.get<SuggestionList<BillSuggestion>>('/suggestions/bills');
    return response.data;
  },

  getRules: async (): Promise<SuggestionList<RuleSuggestion>> => {
    const response = await apiClient.get<SuggestionList<RuleSuggestion>>('/suggestions/rules');
    return response.data;
  },

  dismiss: async (kind: SuggestionKind, key: string): Promise<void> => {
    await apiClient.post('/suggestions/dismissals', { kind, key });
  },

  restore: async (dismissalId: string): Promise<void> => {
    await apiClient.delete(`/suggestions/dismissals/${dismissalId}`);
  },
};
