/**
 * Australian resident individual tax settings by financial year, keyed by the
 * calendar year the year ends in (docs/specs/tax-estimate.md section 5). A year
 * that is not listed has no estimate: nothing is carried forward silently,
 * except the Medicare levy threshold the spec names.
 */
export interface MarginalBand {
  threshold: number;
  rate: number;
}

export interface SurchargeTier {
  /** Single income above which the tier applies; a family's is double. */
  threshold: number;
  rate: number;
}

export interface TaxYearRates {
  brackets: MarginalBand[];
  medicareLevyRate: number;
  /** Below this no levy; above it the levy phases in. */
  medicareLowerThreshold: number;
  medicarePhaseInRate: number;
  surchargeTiers: SurchargeTier[];
  /** Added to the family threshold for each dependent child after the first. */
  surchargeChildStep: number;
  /** Study loan marginal bands below the whole-income band. */
  studyLoanBands: MarginalBand[];
  /** Above this repayment income the whole of it is repaid at `rate`. */
  studyLoanFlat: MarginalBand;
  /** The standard deduction for work-related expenses, 0 before it began. */
  standardDeduction: number;
}

function brackets(secondRate: number): MarginalBand[] {
  return [
    { threshold: 18200, rate: secondRate },
    { threshold: 45000, rate: 0.3 },
    { threshold: 135000, rate: 0.37 },
    { threshold: 190000, rate: 0.45 },
  ];
}

export const TAX_YEAR_RATES: Readonly<Record<number, TaxYearRates>> = {
  2026: {
    brackets: brackets(0.16),
    medicareLevyRate: 0.02,
    medicareLowerThreshold: 28011,
    medicarePhaseInRate: 0.1,
    surchargeTiers: [
      { threshold: 101000, rate: 0.01 },
      { threshold: 118000, rate: 0.0125 },
      { threshold: 158000, rate: 0.015 },
    ],
    surchargeChildStep: 1500,
    studyLoanBands: [
      { threshold: 67000, rate: 0.15 },
      { threshold: 125000, rate: 0.17 },
    ],
    studyLoanFlat: { threshold: 179285, rate: 0.1 },
    standardDeduction: 0,
  },
  2027: {
    brackets: brackets(0.15),
    medicareLevyRate: 0.02,
    medicareLowerThreshold: 28011,
    medicarePhaseInRate: 0.1,
    surchargeTiers: [
      { threshold: 105000, rate: 0.01 },
      { threshold: 123000, rate: 0.0125 },
      { threshold: 164000, rate: 0.015 },
    ],
    surchargeChildStep: 1500,
    studyLoanBands: [
      { threshold: 69528, rate: 0.15 },
      { threshold: 129717, rate: 0.17 },
    ],
    studyLoanFlat: { threshold: 186050, rate: 0.1 },
    standardDeduction: 1000,
  },
};
