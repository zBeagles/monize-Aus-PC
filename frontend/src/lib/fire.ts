import { isAxiosError } from 'axios';
import apiClient from './api';
import { getErrorMessage } from './errors';
import { sumMoney } from './format';
import type {
  FireActualSpending,
  FireAnalysisOptions,
  FireAnalysisResult,
  FireInputs,
  FireProgressReport,
  FireProjection,
  FireScenario,
} from '@/types/fire';

/** The FIRE projection and saved scenarios (docs/specs/fire-projection.md). */
export const fireApi = {
  getDefaults: async (): Promise<FireInputs> => {
    const response = await apiClient.get<FireInputs>('/fire/defaults');
    return response.data;
  },

  project: async (inputs: FireInputs): Promise<FireProjection> => {
    const response = await apiClient.post<FireProjection>('/fire/projection', inputs);
    return response.data;
  },

  /** `retireYear` null tests the scenario's own FIRE year. */
  analyse: async (
    inputs: FireInputs,
    retireYear: number | null,
    options: FireAnalysisOptions,
  ): Promise<FireAnalysisResult> => {
    const response = await apiClient.post<FireAnalysisResult>('/fire/analysis', {
      inputs,
      retireYear,
      ...options,
    });
    return response.data;
  },

  getActualSpending: async (): Promise<FireActualSpending> => {
    const response = await apiClient.get<FireActualSpending>('/fire/spending');
    return response.data;
  },

  /** Records where every saved scenario stands this month and lists every month. */
  recordProgress: async (): Promise<FireProgressReport> => {
    const response = await apiClient.post<FireProgressReport>('/fire/progress');
    return response.data;
  },

  listScenarios: async (): Promise<FireScenario[]> => {
    const response = await apiClient.get<FireScenario[]>('/fire/scenarios');
    return response.data;
  },

  createScenario: async (name: string, inputs: FireInputs): Promise<FireScenario> => {
    const response = await apiClient.post<FireScenario>('/fire/scenarios', { name, inputs });
    return response.data;
  },

  updateScenario: async (
    id: string,
    data: { name?: string; inputs?: FireInputs },
  ): Promise<FireScenario> => {
    const response = await apiClient.patch<FireScenario>(`/fire/scenarios/${id}`, data);
    return response.data;
  },

  deleteScenario: async (id: string): Promise<void> => {
    await apiClient.delete(`/fire/scenarios/${id}`);
  },
};

/**
 * The server's own words when it refused the inputs (a 400, such as an
 * account it cannot value); null for a failure that says nothing about them.
 */
export function refusalReason(error: unknown): string | null {
  if (!isAxiosError(error) || error.response?.status !== 400) return null;
  return getErrorMessage(error, '') || null;
}

/**
 * Fills the tax and pension rules a scenario saved before they existed does
 * not hold, as the server does when it projects one, so the form shows the
 * figures the projection uses.
 */
export function withRuleDefaults(inputs: FireInputs, defaults: FireInputs): FireInputs {
  return {
    ...inputs,
    safeWithdrawalRate: inputs.safeWithdrawalRate ?? defaults.safeWithdrawalRate,
    superAccumulationTaxRate: inputs.superAccumulationTaxRate ?? defaults.superAccumulationTaxRate,
    transferBalanceCap: inputs.transferBalanceCap ?? defaults.transferBalanceCap,
    superMinimumWithdrawals: inputs.superMinimumWithdrawals ?? defaults.superMinimumWithdrawals,
    capitalGains: inputs.capitalGains ?? defaults.capitalGains,
    agePension: inputs.agePension ?? defaults.agePension,
  };
}

/** Every Monize account the scenario names, the Age Pension's included even while it is switched off. */
export function pickedAccountIds(inputs: FireInputs): string[] {
  const pension = inputs.agePension;
  return [
    ...inputs.people.flatMap((p) => [...(p.nonSuperAccountIds ?? []), ...(p.superAccountIds ?? [])]),
    ...(pension?.homeAccountId ? [pension.homeAccountId] : []),
    ...(pension?.exemptAccountIds ?? []),
    ...(pension?.otherAssetAccountIds ?? []),
  ];
}

/** The accounts already in use, each of which can count only once. */
export function accountsInUse(inputs: FireInputs): Set<string> {
  return new Set(pickedAccountIds(inputs.agePension?.applies ? inputs : { ...inputs, agePension: undefined }));
}

/** Spending over `months` averaged to a year, to the whole dollar: it is an estimate. */
export function annualSpending(totals: number[], months: number): number {
  return Math.round((sumMoney(totals) * 12) / months);
}

/** Whether the parts of the return add up to 100% (the server refuses otherwise). */
export function returnMixTotal(inputs: FireInputs): number {
  const m = inputs.returnMix;
  return (
    m.frankedDividends + m.unfrankedIncome + m.discountedGains + m.undiscountedGains + m.unrealisedGains
  );
}

export function returnMixIsComplete(inputs: FireInputs): boolean {
  return Math.abs(returnMixTotal(inputs) - 1) <= 0.000001;
}
