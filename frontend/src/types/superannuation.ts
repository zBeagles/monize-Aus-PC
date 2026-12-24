/**
 * Australian superannuation, mirrored from `backend/src/superannuation/`
 * (docs/specs/superannuation.md). Every figure is the server's; nothing here
 * is recomputed on the client.
 */

export const SUPER_ROLES = [
  'employer',
  'salarySacrifice',
  'personalConcessional',
  'nonConcessional',
  'fees',
  'insurance',
  'tax',
] as const;
export type SuperRole = (typeof SUPER_ROLES)[number];

export const CONCESSIONAL_ROLES = ['employer', 'salarySacrifice', 'personalConcessional'] as const;
export const NON_CONCESSIONAL_ROLES = ['nonConcessional'] as const;
export const DEDUCTION_ROLES = ['fees', 'insurance', 'tax'] as const;

export type SuperRoleField = `${SuperRole}CategoryId`;

export const roleField = (role: SuperRole): SuperRoleField => `${role}CategoryId`;

export type SuperannuationSettingsData = {
  concessionalCap: number;
  nonConcessionalCap: number;
  currencyCode: string;
} & Record<SuperRoleField, string | null>;

export type SuperannuationSettings = SuperannuationSettingsData & {
  /** False while the server answers its defaults. */
  saved: boolean;
};

export type SuperTrackingMethod = 'units' | 'balance';

/** A balance-tracked investment's year (docs/specs/superannuation.md 5d). */
export interface SuperValuationNote {
  missingPrice: boolean;
  missingRatePairs: string[];
  approximate: boolean;
}

export interface SuperInvestmentYear {
  opening: number | null;
  earnings: number | null;
  closing: number | null;
  lastStatementDate: string | null;
  returnPercent: number | null;
  valuation?: SuperValuationNote;
}

/** One fund: the investments sharing a name and an owner (section 5b). */
export interface SuperFundGroup {
  key: string;
  name: string;
  householdMemberId: string | null;
  fundIds: string[];
  currencyCode: string | null;
  opening: number | null;
  earnings: number | null;
  closing: number | null;
}

export interface SuperannuationFund {
  id: string;
  accountId: string;
  accountName: string;
  currencyCode: string;
  isClosed: boolean;
  preservationDate: string | null;
  /** The household member who owns the fund's account; `null` when not assigned. */
  householdMemberId: string | null;
  fundName: string | null;
  trackingMethod: SuperTrackingMethod;
  /** True when the account holds a Super Fund security, so it is a fund with no toggle. */
  detected: boolean;
}

export interface SuperFundYear {
  fundId: string;
  accountId: string;
  accountName: string;
  currencyCode: string;
  preservationDate: string | null;
  householdMemberId: string | null;
  preserved: boolean | null;
  fundName: string | null;
  trackingMethod: SuperTrackingMethod;
  /** `null` for a unit-tracked investment. */
  balances: SuperInvestmentYear | null;
  amounts: Record<SuperRole, number>;
  concessionalTotal: number;
  nonConcessionalTotal: number;
  deductionsTotal: number;
  uncategorisedTransfersIn: { count: number; amount: number };
}

export interface SuperCapUsage {
  cap: number;
  /** `null` while a fund in another currency holds part of it. */
  total: number | null;
  knownSubtotal: number;
  remaining: number | null;
  excludedAccountIds: string[];
}

/**
 * One person's caps against the funds they own (docs/specs/superannuation.md
 * section 5a). `householdMemberId: null` is the funds no member owns.
 */
export interface SuperPersonYear {
  householdMemberId: string | null;
  name: string | null;
  fundIds: string[];
  concessional: SuperCapUsage;
  nonConcessional: SuperCapUsage;
}

export interface SuperannuationSummary {
  financialYear: number;
  startDate: string;
  endDate: string;
  currencyCode: string;
  unconfiguredRoles: SuperRole[];
  funds: SuperFundYear[];
  groups: SuperFundGroup[];
  /** Members who own a fund, in display order, then the unassigned funds. Never empty. */
  people: SuperPersonYear[];
}
