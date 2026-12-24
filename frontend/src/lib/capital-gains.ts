import apiClient from './api';
import type { CapitalGains, CgtSaleMethod } from '@/types/capital-gains';

const memberParam = (memberId: string | null) => (memberId ? { member: memberId } : {});

/** Capital gains for tax (docs/specs/capital-gains-tax.md). */
export const capitalGainsApi = {
  get: async (year: number, memberId: string | null): Promise<CapitalGains> => {
    const response = await apiClient.get<CapitalGains>('/capital-gains', {
      params: { year, ...memberParam(memberId) },
    });
    return response.data;
  },

  /** State the losses carried into a year; a null amount clears them. */
  setOpeningLoss: async (
    memberId: string | null,
    financialYear: number,
    amount: number | null,
  ): Promise<void> => {
    await apiClient.put(
      '/capital-gains/opening-losses',
      { financialYear, amount },
      { params: memberParam(memberId) },
    );
  },

  setSaleMethod: async (transactionId: string, method: CgtSaleMethod): Promise<void> => {
    await apiClient.put(`/capital-gains/sales/${transactionId}/method`, { method });
  },
};
