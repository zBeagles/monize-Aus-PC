import apiClient from './api';
import { invalidateBalanceCaches, invalidateCache } from './apiCache';
import type {
  SuperCarryForward,
  SuperCarryInput,
  SuperannuationFund,
  SuperannuationSettings,
  SuperannuationSettingsData,
  SuperannuationSummary,
  SuperTrackingMethod,
  SuperTransactionData,
} from '@/types/superannuation';

/**
 * Australian superannuation (docs/specs/superannuation.md section 6). Not
 * cached: the summary reads the ledger, which any register edit moves, and
 * the page loads it once.
 */
export const superannuationApi = {
  getSettings: async (): Promise<SuperannuationSettings> => {
    const response = await apiClient.get<SuperannuationSettings>('/superannuation/settings');
    return response.data;
  },

  updateSettings: async (data: SuperannuationSettingsData): Promise<SuperannuationSettings> => {
    const response = await apiClient.put<SuperannuationSettings>('/superannuation/settings', data);
    return response.data;
  },

  listFunds: async (): Promise<SuperannuationFund[]> => {
    const response = await apiClient.get<SuperannuationFund[]>('/superannuation/funds');
    return response.data;
  },

  /** Mark an investment account as a fund, or change its preservation date. */
  upsertFund: async (
    accountId: string,
    preservationDate: string | null,
    investment?: { fundName: string | null; trackingMethod: SuperTrackingMethod },
  ): Promise<SuperannuationFund> => {
    const response = await apiClient.put<SuperannuationFund>(`/superannuation/funds/${accountId}`, {
      preservationDate,
      ...investment,
    });
    return response.data;
  },

  /** The balance a fund states on a date; the difference is recorded as earnings. */
  recordBalance: async (
    accountId: string,
    date: string,
    balance: number,
  ): Promise<{ earnings: number; transactionId: string | null }> => {
    const response = await apiClient.post<{ earnings: number; transactionId: string | null }>(
      `/superannuation/funds/${accountId}/balance`,
      { date, balance },
    );
    return response.data;
  },

  /** Write a contribution, deduction or earnings row; with `transactionId`, change one. */
  saveTransaction: async (
    accountId: string,
    data: SuperTransactionData,
    transactionId?: string,
  ): Promise<{ transactionId: string }> => {
    const url = `/superannuation/funds/${accountId}/transactions`;
    const response = transactionId
      ? await apiClient.put<{ transactionId: string }>(`${url}/${transactionId}`, data)
      : await apiClient.post<{ transactionId: string }>(url, data);
    invalidateBalanceCaches();
    // The first row of a kind can create its category.
    invalidateCache('categories:');
    return response.data;
  },

  getCarryForward: async (financialYear: number): Promise<SuperCarryForward> => {
    const response = await apiClient.get<SuperCarryForward>('/superannuation/carry-forward', {
      params: { financialYear },
    });
    return response.data;
  },

  /** State a total super balance or an unused amount; a null amount clears it. */
  setCarryForward: async (input: SuperCarryInput): Promise<void> => {
    await apiClient.put('/superannuation/carry-forward', input);
  },

  removeFund: async (accountId: string): Promise<void> => {
    await apiClient.delete(`/superannuation/funds/${accountId}`);
  },

  /** `financialYear` is the year the superannuation year ends in. */
  getSummary: async (financialYear: number): Promise<SuperannuationSummary> => {
    const response = await apiClient.get<SuperannuationSummary>('/superannuation/summary', {
      params: { financialYear },
    });
    return response.data;
  },
};

/** The superannuation year (1 July to 30 June) holding `ymd`, named by the year it ends in. */
export function superannuationYearOf(ymd: string): number {
  const [year, month] = ymd.split('-').map(Number);
  return month >= 7 ? year + 1 : year;
}
