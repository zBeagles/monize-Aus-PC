import { MONEY_SCALE, roundMoney } from "../common/round.util";

/**
 * One person's part of a ledger row in the Tax summary
 * (docs/specs/household-members.md section 3): the whole row when the
 * person owns its account, an equal share among every household member when
 * the account is joint or not assigned (`null`), nothing when someone else
 * owns it. Everyone's view (no person selected) takes every row whole.
 */
export interface TaxMemberScope {
  /** The selected person. */
  memberId: string;
  /** How many people a joint account is split between (at least 1). */
  memberCount: number;
}

export function taxMemberShare(
  accountMemberId: string | null | undefined,
  scope: TaxMemberScope | null,
): number {
  if (!scope) return 1;
  if (accountMemberId === scope.memberId) return 1;
  if (accountMemberId === null || accountMemberId === undefined) {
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
