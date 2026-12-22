import apiClient from './api';
import type { TaxEstimate, TaxEstimateInputs } from '@/types/tax-estimate';

const params = (year: number, memberId: string | null) => ({
  year,
  ...(memberId ? { member: memberId } : {}),
});

/** The tax bill estimate (docs/specs/tax-estimate.md). */
export const taxEstimateApi = {
  get: async (year: number, memberId: string | null): Promise<TaxEstimate> => {
    const response = await apiClient.get<TaxEstimate>('/tax-estimate', {
      params: params(year, memberId),
    });
    return response.data;
  },

  save: async (
    year: number,
    memberId: string | null,
    inputs: TaxEstimateInputs,
  ): Promise<TaxEstimate> => {
    const response = await apiClient.put<TaxEstimate>('/tax-estimate/inputs', inputs, {
      params: params(year, memberId),
    });
    return response.data;
  },
};
