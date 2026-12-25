/** Capital gains for tax (docs/specs/capital-gains-tax.md). */
export const CGT_SALE_METHODS = ['fifo', 'lowestGain'] as const;
export type CgtSaleMethod = (typeof CGT_SALE_METHODS)[number];

export type CgtGap =
  | 'unknownCost'
  | 'unknownRate'
  | 'unknownPurchaseDate'
  | 'unitsNotRecorded'
  | 'changedOwner'
  | 'noUnits'
  | 'unknownValue'
  | 'unknownCpi';

export interface CapitalGainsParcel {
  /** Null when the purchase date is not recorded. */
  acquiredOn: string | null;
  quantity: number;
  proceeds: number | null;
  cost: number | null;
  gain: number | null;
  discountable: boolean;
  gap: CgtGap | null;
  /** From 1 July 2027: which side of that day the line's gain accrued. */
  period?: 'beforeReform' | 'afterReform';
}

export interface CapitalGainsDisposal {
  transactionId: string;
  date: string;
  /**
   * `costBase`: a return of capital or AMIT decrease beyond the parcel's cost.
   * `ownerChange`: units moved to another person or into super.
   */
  kind: 'sale' | 'costBase' | 'ownerChange';
  accountId: string;
  accountName: string | null;
  securityId: string;
  symbol: string | null;
  securityName: string | null;
  method: CgtSaleMethod | null;
  /** The person's part of the holding: 1, or an equal share of a joint one. */
  share: number;
  quantity: number;
  proceeds: number | null;
  cost: number | null;
  gain: number | null;
  parcels: CapitalGainsParcel[];
}

export interface CapitalGainsGap {
  securityId: string;
  symbol: string | null;
  securityName: string | null;
  accountName: string | null;
  reason: CgtGap;
  pairs: string[];
}

export interface CapitalGainsSummary {
  otherGains: number;
  discountGains: number;
  losses: number;
  lossesBroughtForward: number;
  lossesApplied: number;
  discount: number;
  /** Null when anything it depends on is unknown. */
  netCapitalGain: number | null;
  knownNetCapitalGain: number;
  lossesCarriedForward: number;
  statementOtherGains: number;
  statementDiscountGains: number;
  netGainBeyondStatements: number | null;
  /** Gains left under the rules from 1 July 2027. */
  /** Null when the net gain is. */
  newRulesGain: number | null;
}

export interface CapitalGainsCpi {
  /** `YYYY-Qn`, a calendar quarter. */
  quarter: string;
  value: number;
}

export type CapitalGainsUnavailableStatus =
  | 'unsupportedYear'
  | 'financialYearNotJuly'
  | 'currencyNotAud'
  | 'choosePerson'
  | 'notStarted';

export interface CapitalGains {
  financialYear: number;
  startDate: string;
  endDate: string;
  householdMemberId: string | null;
  openingLoss: { financialYear: number; amount: number } | null;
  /** Entered before the household had people; not counted for anyone. */
  unassignedOpeningLoss: { financialYear: number; amount: number } | null;
  disposals: CapitalGainsDisposal[];
  gaps: CapitalGainsGap[];
  unknownPriorYears: number[];
  missingCurrencies: string[];
  cpi: CapitalGainsCpi[];
  /** Quarters whose CPI number a figure is waiting on. */
  missingQuarters: string[];
  summary: CapitalGainsSummary | null;
  unavailable: CapitalGainsUnavailableStatus | null;
}
