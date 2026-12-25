import type {
  CgtDisposal,
  CgtDisposalParcel,
  CgtGap,
  CgtSaleMethod,
} from "./cgt-parcels";
import type { CgtYearResult } from "./cgt-year";

/** Losses a person carried into a year, as their last return states them. */
export interface CgtOpeningLoss {
  memberId: string | null;
  financialYear: number;
  amount: number;
}

/**
 * `user_preferences.capital_gains_settings`. Ids are values, never keys: a
 * restore gives rows new ids and rewrites values only.
 */
export interface CapitalGainsSettings {
  openingLosses: CgtOpeningLoss[];
  saleMethods: Array<{ transactionId: string; method: CgtSaleMethod }>;
  /** CPI index numbers the owner typed, for quarters the app does not hold. */
  cpi: CgtCpiQuarter[];
}

export interface CgtCpiQuarter {
  /** `YYYY-Qn`, a calendar quarter. */
  quarter: string;
  value: number;
}

export type CapitalGainsUnavailableStatus =
  | "unsupportedYear"
  | "financialYearNotJuly"
  | "currencyNotAud"
  | "choosePerson"
  | "notStarted";

export interface CapitalGainsDisposal {
  transactionId: string;
  date: string;
  kind: CgtDisposal["kind"];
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
  parcels: CgtDisposalParcel[];
}

/** A holding whose figures are not all known, and why. */
export interface CapitalGainsGap {
  securityId: string;
  symbol: string | null;
  securityName: string | null;
  accountName: string | null;
  reason: CgtGap;
  /** The currency pairs with no rate, for `unknownRate`. */
  pairs: string[];
}

export interface CapitalGainsSummary extends Omit<
  CgtYearResult,
  "netCapitalGain" | "newRulesGain"
> {
  /** Null when the net gain is. */
  newRulesGain: number | null;
  /** Null when anything it depends on is unknown. */
  netCapitalGain: number | null;
  /** The figure from what is known, when `netCapitalGain` is null. */
  knownNetCapitalGain: number;
  /** Gains from investment tax statements, inside the gains above. */
  statementOtherGains: number;
  statementDiscountGains: number;
  /** `netCapitalGain` less the statement gains the Tax Summary already counts. */
  netGainBeyondStatements: number | null;
}

export interface CapitalGainsResponse {
  financialYear: number;
  startDate: string;
  endDate: string;
  householdMemberId: string | null;
  openingLoss: Omit<CgtOpeningLoss, "memberId"> | null;
  /**
   * A loss stated before the household had people, so it is nobody's. Not
   * counted; shown until one is stated for a person.
   */
  unassignedOpeningLoss: Omit<CgtOpeningLoss, "memberId"> | null;
  disposals: CapitalGainsDisposal[];
  gaps: CapitalGainsGap[];
  /** Earlier years whose unknown figures leave the carried loss unknown. */
  unknownPriorYears: number[];
  /** Statement currencies with no rate into AUD, this year's or an earlier one's. */
  missingCurrencies: string[];
  /** From 1 July 2027: the typed CPI numbers, and the quarters still needed. */
  cpi: CgtCpiQuarter[];
  missingQuarters: string[];
  summary: CapitalGainsSummary | null;
  unavailable: CapitalGainsUnavailableStatus | null;
}
