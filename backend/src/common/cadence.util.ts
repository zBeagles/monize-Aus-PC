import type { FrequencyType } from "./recurrence";
import { parseYMD } from "./ymd-calendar";

/**
 * The one classifier of an observed payment cadence, read by the recurring
 * charge query and by the Bills & Deposits suggestions so they cannot disagree.
 * The median gap picks the band, so one skipped or late payment does not move
 * it; `null` means no steady cadence.
 */
const BANDS: ReadonlyArray<{
  frequency: FrequencyType;
  min: number;
  max: number;
}> = [
  { frequency: "WEEKLY", min: 5, max: 10 },
  { frequency: "BIWEEKLY", min: 12, max: 18 },
  { frequency: "MONTHLY", min: 26, max: 35 },
  { frequency: "EVERY2MONTHS", min: 54, max: 68 },
  { frequency: "QUARTERLY", min: 80, max: 100 },
  { frequency: "EVERY4MONTHS", min: 112, max: 132 },
  { frequency: "SEMIANNUAL", min: 170, max: 195 },
  { frequency: "YEARLY", min: 350, max: 380 },
];

/** The share of gaps that must sit in the band. */
const REGULAR_SHARE = 0.7;

export function dayNumber(ymd: string): number {
  const { y, m, d } = parseYMD(ymd);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * How many gaps sit in the band. One late (or early) payment bends the gap on
 * each side of it, so a neighbouring pair that adds up to two cycles counts as
 * two regular gaps.
 */
function regularGaps(
  gaps: readonly number[],
  band: { min: number; max: number },
): number {
  const inBand = (g: number) => g >= band.min && g <= band.max;
  let count = 0;
  for (let i = 0; i < gaps.length; i++) {
    if (inBand(gaps[i])) {
      count += 1;
    } else if (i + 1 < gaps.length && !inBand(gaps[i + 1])) {
      const pair = gaps[i] + gaps[i + 1];
      if (pair >= band.min * 2 && pair <= band.max * 2) {
        count += 2;
        i += 1;
      }
    }
  }
  return count;
}

export function classifyCadence(
  dates: readonly string[],
): FrequencyType | null {
  if (dates.length < 2) return null;
  const gaps = dates
    .slice(1)
    .map((date, i) => dayNumber(date) - dayNumber(dates[i]));
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor((sorted.length - 1) / 2)];
  const band = BANDS.find((b) => median >= b.min && median <= b.max);
  if (!band) return null;
  if (regularGaps(gaps, band) / gaps.length < REGULAR_SHARE) return null;

  const daysOfMonth = dates.map((date) => parseYMD(date).d);
  // Four-weekly drifts through the month; monthly stays near one day.
  if (
    band.frequency === "MONTHLY" &&
    gaps.filter((g) => g === 28).length / gaps.length >= REGULAR_SHARE &&
    Math.max(...daysOfMonth) - Math.min(...daysOfMonth) > 3
  ) {
    return "EVERY4WEEKS";
  }
  // Twice a month lands on two days of the month; fortnightly drifts.
  if (
    band.frequency === "BIWEEKLY" &&
    dates.length >= 4 &&
    new Set(daysOfMonth.map((d) => (d >= 28 ? 28 : d))).size <= 2
  ) {
    return "SEMIMONTHLY";
  }
  return band.frequency;
}
