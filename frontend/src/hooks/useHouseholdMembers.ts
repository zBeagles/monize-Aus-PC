import { useReportData } from '@/hooks/useReportData';
import { householdMembersApi } from '@/lib/household-members';
import { useAuthStore } from '@/store/authStore';
import type { HouseholdMember } from '@/types/household-member';

export interface HouseholdMembersState {
  /** In display order, as the server sorts them (`sort_order`, then name). */
  members: HouseholdMember[];
  /** False until the list is in hand (still loading, failed, or a delegate). */
  loaded: boolean;
  isLoading: boolean;
  error: Error | null;
  reload: () => void;
}

/**
 * The people in the household (docs/specs/household-members.md). The routes
 * are owner-only, so an acting delegate asks for nothing and gets an empty
 * list rather than a 403.
 */
export function useHouseholdMembers(): HouseholdMembersState {
  const isDelegate = useAuthStore((s) => !!s.actingAsUserId);
  const { data, isLoading, error, reload } = useReportData<HouseholdMember[]>(
    () => (isDelegate ? Promise.resolve([]) : householdMembersApi.getAll()),
    [isDelegate],
  );
  return {
    members: data ?? [],
    loaded: data !== null,
    isLoading,
    error,
    reload,
  };
}
