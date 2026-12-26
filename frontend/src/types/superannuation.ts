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
  /** The cash half of a pair, where the fund's money sits; `null` for a standalone account. */
  linkedAccountId: string | null;
  currencyCode: string;
  isClosed: boolean;
  preservationDate: string | null;
  /** The household member who owns the fund's account; `null` when not assigned. */
  householdMemberId: string | null;
  fundName: string | null;
  trackingMethod: SuperTrackingMethod;
  /** True when the account holds a Super Fund security, so it is a fund with no toggle. */
  detected: boolean;
  /** What marks its earnings rows; `null` for units, or before the first. */
  earningsCategoryId: string | null;
}

/** What a row of a super fund can be (docs/specs/superannuation.md 5g). */
export const SUPER_TRANSACTION_TYPES = [...SUPER_ROLES, 'earnings', 'other'] as const;
export type SuperTransactionType = (typeof SUPER_TRANSACTION_TYPES)[number];

/** The amount carries no sign of its own; a negative one reverses the kind. */
export interface SuperTransactionData {
  type: SuperTransactionType;
  date: string;
  amount: number;
  description: string | null;
  /** For `other` only. */
  direction?: 'in' | 'out';
  categoryId?: string | null;
  /** The investment option earnings belong to, where the fund has options. */
  optionId?: string | null;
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

export interface SuperCarryYear {
  financialYear: number;
  /** Null when the records cannot say. */
  unused: number | null;
  /** The contributions the owner typed for the year, if any. */
  stated: number | null;
}

export interface SuperCarryPerson {
  householdMemberId: string | null;
  cap: number;
  balance: number | null;
  eligible: boolean | null;
  years: SuperCarryYear[];
  carried: number | null;
  knownCarried: number;
  availableCap: number | null;
  balanceNeeded: number[];
  contributed: number | null;
}

export interface SuperCarryForward {
  financialYear: number;
  currencyCode: string;
  applies: boolean;
  people: SuperCarryPerson[];
}

export interface SuperCarryInput {
  kind: 'balance' | 'contributions';
  financialYear: number;
  amount: number | null;
  householdMemberId: string | null;
}

export interface SuperOption {
  id: string;
  securityId: string;
  symbol: string;
  name: string;
  /** `value`: a stated amount held beside a units fund's holdings. */
  kind: 'shared' | 'value';
  /** `null` for a `value` option, and while the entries are inconsistent. */
  balance: number | null;
  cost: number | null;
}

export interface SuperOptionSplit {
  effectiveDate: string;
  optionId: string;
  percent: number;
}

export interface SuperOptionSwitch {
  id: string;
  date: string;
  fromOptionId: string;
  toOptionId: string;
  amount: number;
}

export interface SuperOptions {
  options: SuperOption[];
  splits: SuperOptionSplit[];
  switches: SuperOptionSwitch[];
  beforeSwitching: number | null;
  inconsistent: { date: string; switchId: string | null } | null;
}
