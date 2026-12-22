import { MONEY_SCALE, roundMoney } from "../common/round.util";

/**
 * Whose a Tax Summary row is (docs/specs/household-members.md section 3). A
 * joint bank account cannot say whose salary it received, so a row outside an
 * investment account belongs to the person its category names (its own or
 * its nearest ancestor's), then to its account's owner. A row of an
 * investment or super account, and an investment posting, belongs to the
 * account's owner. `null` is joint or not assigned.
 */
export function taxRowMember(row: {
  followsAccount: boolean;
  accountMemberId: string | null | undefined;
  categoryMemberId: string | null | undefined;
}): string | null {
  if (row.followsAccount) return row.accountMemberId ?? null;
  return row.categoryMemberId ?? row.accountMemberId ?? null;
}

/**
 * One person's part of a ledger row in the Tax summary: the whole row when it
 * is theirs ({@link taxRowMember}), an equal share among every household
 * member when it is joint or not assigned (`null`), nothing when it is
 * someone else's. Everyone's view (no person selected) takes every row whole.
 */
export interface TaxMemberScope {
  /** The selected person. */
  memberId: string;
  /** How many people a joint account is split between (at least 1). */
  memberCount: number;
}

export function taxMemberShare(
  rowMemberId: string | null | undefined,
  scope: TaxMemberScope | null,
): number {
  if (!scope) return 1;
  if (rowMemberId === scope.memberId) return 1;
  if (rowMemberId === null || rowMemberId === undefined) {
    return 1 / Math.max(1, scope.memberCount);
  }
  return 0;
}

/**
 * `amount` scaled by a share, rounded at the stored money scale so a coin's
 * eight places survive and a fiat amount loses nothing before conversion.
 */
export function applyTaxMemberShare(amount: number, share: number): number {
  return share === 1 ? amount : roundMoney(amount * share, MONEY_SCALE);
}
