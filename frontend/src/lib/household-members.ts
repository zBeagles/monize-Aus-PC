import apiClient from './api';
import type { HouseholdMember, HouseholdMemberInput } from '@/types/household-member';

/** The people in the household (docs/specs/household-members.md section 4). */
export const householdMembersApi = {
  /** In display order (`sort_order`, then name). */
  getAll: async (): Promise<HouseholdMember[]> => {
    const response = await apiClient.get<HouseholdMember[]>('/household-members');
    return response.data;
  },

  create: async (data: { name: string; sortOrder?: number }): Promise<HouseholdMember> => {
    const response = await apiClient.post<HouseholdMember>('/household-members', data);
    return response.data;
  },

  update: async (id: string, data: HouseholdMemberInput): Promise<HouseholdMember> => {
    const response = await apiClient.patch<HouseholdMember>(`/household-members/${id}`, data);
    return response.data;
  },

  /** Their accounts become joint (not assigned); no transaction changes. */
  remove: async (id: string): Promise<void> => {
    await apiClient.delete(`/household-members/${id}`);
  },
};
