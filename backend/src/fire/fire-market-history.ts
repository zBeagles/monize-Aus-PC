/**
 * Australian shares and inflation by calendar year, in percent, for replaying
 * past markets (docs/specs/fire-projection.md, section 10). Bundled, so the
 * planner looks nothing up.
 *
 * Shares: the All Ordinaries Accumulation Index, dividends included, before
 * fees and tax, as published in "Australian sharemarket returns 1900-2024"
 * (MLC and Market Index). Its publisher warns that figures before 1980 differ
 * between sources; editions also differ by up to five points in 1992-2000.
 * Inflation: the Consumer Price Index, December quarter on the one a year
 * before (rateinflation.com, from the ABS series), so both cover the same
 * twelve months.
 */
export const MARKET_HISTORY_START = 1950;

/** [share return, inflation] for each year from `MARKET_HISTORY_START`. */
export const MARKET_HISTORY: ReadonlyArray<readonly [number, number]> = [
  // 1950
  [32.9, 10.84],
  [-3.3, 25.55],
  [-11.8, 9.8],
  [14.8, 1.83],
  [20.6, 0.67],
  [12.1, 3.57],
  [10.3, 6.68],
  [18.3, 0.81],
  [22.8, 1.4],
  [47.1, 2.37],
  // 1960
  [-7.3, 4.44],
  [16.0, 0.74],
  [5.0, 0.0],
  [28.6, 0.73],
  [6.6, 3.46],
  [-7.1, 4.05],
  [10.2, 2.71],
  [42.9, 3.13],
  [42.5, 2.56],
  [14.7, 2.96],
  // 1970
  [-16.2, 4.69],
  [4.3, 7.23],
  [26.4, 4.72],
  [-23.3, 13.0],
  [-26.9, 16.29],
  [62.9, 14.4],
  [5.2, 14.21],
  [20.2, 9.22],
  [22.2, 7.76],
  [46.3, 10.06],
  // 1980
  [48.9, 9.2],
  [-12.9, 11.23],
  [-13.9, 11.05],
  [66.8, 8.62],
  [-2.3, 2.61],
  [44.1, 8.2],
  [52.2, 9.75],
  [-7.9, 7.13],
  [17.9, 7.62],
  [17.4, 7.82],
  // 1990
  [-17.5, 6.86],
  [34.2, 1.51],
  [-2.3, 0.26],
  [45.4, 1.97],
  [-8.7, 2.54],
  [20.2, 5.04],
  [13.4, 1.53],
  [14.7, -0.26],
  [10.3, 1.55],
  [16.1, 1.83],
  // 2000
  [3.6, 5.82],
  [10.1, 3.13],
  [-8.1, 3.0],
  [15.9, 2.41],
  [27.6, 2.55],
  [21.1, 2.81],
  [25.0, 3.25],
  [18.0, 2.96],
  [-40.4, 3.67],
  [39.6, 2.1],
  // 2010
  [3.3, 2.67],
  [-11.4, 3.09],
  [18.8, 2.21],
  [19.7, 2.68],
  [5.0, 1.72],
  [3.8, 1.69],
  [11.6, 1.47],
  [12.5, 1.95],
  [-3.5, 1.76],
  [24.1, 1.84],
  // 2020
  [3.6, 0.87],
  [17.7, 3.48],
  [-3.0, 7.86],
  [13.0, 4.05],
  [11.4, 2.41],
];

/** Each year's share return after that year's inflation, as a fraction. */
export function realShareReturns(): number[] {
  return MARKET_HISTORY.map(
    ([shares, inflation]) => (1 + shares / 100) / (1 + inflation / 100) - 1,
  );
}
