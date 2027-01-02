import apiClient from './api';
import type {
  CreateInvestmentTaxStatementData,
  InvestmentTaxStatement,
  HoldingPair,
  SecurityCostBase,
  StatementPdfReading,
  UpdateInvestmentTaxStatementData,
} from '@/types/investment-tax-statement';

/** End-of-financial-year tax statements per holding (docs/specs/investment-tax-statements.md). */
export const investmentTaxStatementsApi = {
  /** One financial year's statements, named by the year it ends in. */
  list: async (financialYear: number): Promise<InvestmentTaxStatement[]> => {
    const response = await apiClient.get<InvestmentTaxStatement[]>('/investment-tax-statements', {
      params: { year: financialYear },
    });
    return response.data;
  },

  /** One security's statements (every year) and their effect on its cost base. */
  securityCostBase: async (securityId: string): Promise<SecurityCostBase> => {
    const response = await apiClient.get<SecurityCostBase>(
      `/investment-tax-statements/securities/${securityId}/cost-base`,
    );
    return response.data;
  },

  holdingPairs: async (through: number): Promise<HoldingPair[]> => {
    const response = await apiClient.get<HoldingPair[]>('/investment-tax-statements/holding-pairs', {
      params: { through },
    });
    return response.data;
  },

  readPdf: async (file: File): Promise<StatementPdfReading> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post<StatementPdfReading>('/investment-tax-statements/read-pdf', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  create: async (data: CreateInvestmentTaxStatementData): Promise<InvestmentTaxStatement> => {
    const response = await apiClient.post<InvestmentTaxStatement>('/investment-tax-statements', data);
    return response.data;
  },

  update: async (id: string, data: UpdateInvestmentTaxStatementData): Promise<InvestmentTaxStatement> => {
    const response = await apiClient.patch<InvestmentTaxStatement>(`/investment-tax-statements/${id}`, data);
    return response.data;
  },

  remove: async (id: string): Promise<void> => {
    await apiClient.delete(`/investment-tax-statements/${id}`);
  },
};
