/**
 * A person in the household, mirrored from `backend/src/household-members/`
 * (docs/specs/household-members.md). An account belongs to at most one member
 * (`Account.householdMemberId`); `null` there means joint or not assigned.
 */
export interface HouseholdMember {
  id: string;
  name: string;
  sortOrder: number;
  /** How many accounts name this member. */
  accountCount: number;
}

export interface HouseholdMemberInput {
  name?: string;
  sortOrder?: number;
}
