/**
 * Australian resident individual tax settings by financial year, keyed by the
 * calendar year the year ends in, FY2000 to FY2027 (docs/specs/tax-estimate.md
 * section 5). A year that is not listed has no estimate. The brackets and levy
 * rate are the starting values the owner may replace for a year.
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

/**
 * A non-refundable offset: `base`, changed by `rate` for each dollar of
 * taxable income inside each segment, never below zero.
 */
export interface OffsetSchedule {
  base: number;
  segments: { from: number; to: number | null; rate: number }[];
  /** Above this taxable income the offset is nil. */
  nilAbove?: number;
}

export interface StudyLoanRates {
  /** Marginal bands below the whole-income band. */
  bands: MarginalBand[];
  /** Above this repayment income the whole of it is repaid at `rate`. */
  flat: MarginalBand;
}

export interface TaxYearRates {
  brackets: MarginalBand[];
  medicareLevyRate: number;
  /** Below this no levy; above it the levy phases in. */
  medicareLowerThreshold: number;
  medicarePhaseInRate: number;
  offsets: OffsetSchedule[];
  /** Temporary levies on top of income tax, as marginal bands. */
  otherLevies: MarginalBand[];
  surchargeTiers: SurchargeTier[];
  /** Added to the family threshold for each dependent child after the first. */
  surchargeChildStep: number;
  /** `null` for a year whose repayments are not worked out. */
  studyLoan: StudyLoanRates | null;
  /** The standard deduction for work-related expenses, 0 before it began. */
  standardDeduction: number;
  /** Excess franking credits are refunded from FY2001. */
  frankingRefundable: boolean;
  /**
   * The surcharge tests reportable super and net investment losses as well,
   * from FY2010.
   */
  surchargeCountsSuperAndLosses: boolean;
}

/** `[threshold, rate %]` pairs. */
const bands = (...pairs: [number, number][]): MarginalBand[] =>
  pairs.map(([threshold, percent]) => ({
    threshold,
    rate: Math.round(percent * 100) / 10000,
  }));

const BRACKETS: Record<number, MarginalBand[]> = {
  2000: bands([5400, 20], [20700, 34], [38000, 43], [50000, 47]),
  2001: bands([6000, 17], [20000, 30], [50000, 42], [60000, 47]),
  2004: bands([6000, 17], [21600, 30], [52000, 42], [62500, 47]),
  2005: bands([6000, 17], [21600, 30], [58000, 42], [70000, 47]),
  2006: bands([6000, 15], [21600, 30], [63000, 42], [95000, 47]),
  2007: bands([6000, 15], [25000, 30], [75000, 40], [150000, 45]),
  2008: bands([6000, 15], [30000, 30], [75000, 40], [150000, 45]),
  2009: bands([6000, 15], [34000, 30], [80000, 40], [180000, 45]),
  2010: bands([6000, 15], [35000, 30], [80000, 38], [180000, 45]),
  2011: bands([6000, 15], [37000, 30], [80000, 37], [180000, 45]),
  2013: bands([18200, 19], [37000, 32.5], [80000, 37], [180000, 45]),
  2017: bands([18200, 19], [37000, 32.5], [87000, 37], [180000, 45]),
  2019: bands([18200, 19], [37000, 32.5], [90000, 37], [180000, 45]),
  2021: bands([18200, 19], [45000, 32.5], [120000, 37], [180000, 45]),
  2025: bands([18200, 16], [45000, 30], [135000, 37], [190000, 45]),
  2027: bands([18200, 15], [45000, 30], [135000, 37], [190000, 45]),
};

/** Single thresholds below which there is no Medicare levy. */
const MEDICARE_THRESHOLDS: Record<number, number> = {
  2000: 13550,
  2001: 13807,
  2002: 14539,
  2003: 15062,
  2004: 15529,
  2005: 15902,
  2006: 16284,
  2007: 16740,
  2008: 17309,
  2009: 17794,
  2010: 18488,
  2011: 18839,
  2012: 19404,
  2013: 20542,
  2014: 20542,
  2015: 20896,
  2016: 21335,
  2017: 21655,
  2018: 21980,
  2019: 22398,
  2020: 22801,
  2021: 23226,
  2022: 23365,
  2023: 24276,
  2024: 26000,
  2025: 27222,
  2026: 28011,
  2027: 28011,
};

const lowIncome = (
  base: number,
  from: number,
  rate: number,
): OffsetSchedule => ({
  base,
  segments: [{ from, to: null, rate: -rate }],
});

const TWO_STEP_LOW_INCOME: OffsetSchedule = {
  base: 700,
  segments: [
    { from: 37500, to: 45000, rate: -0.05 },
    { from: 45000, to: null, rate: -0.015 },
  ],
};

/** The low and middle income offset of FY2019 to FY2022. */
const lowMiddle = (extra: number): OffsetSchedule => ({
  base: 255 + extra,
  segments: [
    { from: 37000, to: 48000, rate: 0.075 },
    { from: 90000, to: null, rate: -0.03 },
  ],
  nilAbove: 126000,
});

function offsetsFor(year: number): OffsetSchedule[] {
  if (year <= 2003) return [lowIncome(150, 20700, 0.04)];
  if (year <= 2006) return [lowIncome(235, 21600, 0.04)];
  if (year === 2007) return [lowIncome(600, 25000, 0.04)];
  if (year === 2008) return [lowIncome(750, 30000, 0.04)];
  if (year === 2009) return [lowIncome(1200, 30000, 0.04)];
  if (year === 2010) return [lowIncome(1350, 30000, 0.04)];
  if (year <= 2012) return [lowIncome(1500, 30000, 0.04)];
  if (year <= 2018) return [lowIncome(445, 37000, 0.015)];
  if (year <= 2020) return [lowIncome(445, 37000, 0.015), lowMiddle(0)];
  if (year === 2021) return [TWO_STEP_LOW_INCOME, lowMiddle(0)];
  if (year === 2022) return [TWO_STEP_LOW_INCOME, lowMiddle(420)];
  return [TWO_STEP_LOW_INCOME];
}

function otherLeviesFor(year: number): MarginalBand[] {
  // The flood levy, then the temporary budget repair levy.
  if (year === 2012) return bands([50000, 0.5], [100000, 1]);
  if (year >= 2015 && year <= 2017) return bands([180000, 2]);
  return [];
}

/** `[1%, 1.25%, 1.5%]` thresholds; a single number is a flat 1%. */
function surchargeFor(year: number): SurchargeTier[] {
  const tiers = (first: number, second: number, third: number) => [
    { threshold: first, rate: 0.01 },
    { threshold: second, rate: 0.0125 },
    { threshold: third, rate: 0.015 },
  ];
  const flat = (threshold: number) => [{ threshold, rate: 0.01 }];
  if (year <= 2008) return flat(50000);
  if (year === 2009) return flat(70000);
  if (year === 2010) return flat(73000);
  if (year === 2011) return flat(77000);
  if (year === 2012) return flat(80000);
  if (year === 2013) return tiers(84000, 97000, 130000);
  if (year === 2014) return tiers(88000, 102000, 136000);
  if (year <= 2023) return tiers(90000, 105000, 140000);
  if (year === 2024) return tiers(93000, 108000, 144000);
  if (year === 2025) return tiers(97000, 113000, 151000);
  if (year === 2026) return tiers(101000, 118000, 158000);
  return tiers(105000, 123000, 164000);
}

const STUDY_LOANS: Record<number, StudyLoanRates> = {
  2026: {
    bands: bands([67000, 15], [125000, 17]),
    flat: { threshold: 179285, rate: 0.1 },
  },
  2027: {
    bands: bands([69528, 15], [129717, 17]),
    flat: { threshold: 186050, rate: 0.1 },
  },
};

export const FIRST_TAX_YEAR = 2000;
export const LAST_TAX_YEAR = 2027;

function yearRates(year: number): TaxYearRates {
  // Brackets are listed where they changed.
  const changed = Math.max(
    ...Object.keys(BRACKETS)
      .map(Number)
      .filter((start) => start <= year),
  );
  return {
    brackets: BRACKETS[changed],
    medicareLevyRate: year >= 2015 ? 0.02 : 0.015,
    medicareLowerThreshold: MEDICARE_THRESHOLDS[year],
    medicarePhaseInRate: year <= 2006 ? 0.2 : 0.1,
    offsets: offsetsFor(year),
    otherLevies: otherLeviesFor(year),
    surchargeTiers: surchargeFor(year),
    surchargeChildStep: 1500,
    studyLoan: STUDY_LOANS[year] ?? null,
    standardDeduction: year >= 2027 ? 1000 : 0,
    frankingRefundable: year >= 2001,
    surchargeCountsSuperAndLosses: year >= 2010,
  };
}

export const TAX_YEAR_RATES: Readonly<Record<number, TaxYearRates>> =
  Object.fromEntries(
    Array.from({ length: LAST_TAX_YEAR - FIRST_TAX_YEAR + 1 }, (_, i) => [
      FIRST_TAX_YEAR + i,
      yearRates(FIRST_TAX_YEAR + i),
    ]),
  );
