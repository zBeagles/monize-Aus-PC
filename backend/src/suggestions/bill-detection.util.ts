import { classifyCadence, dayNumber } from "../common/cadence.util";
import {
  calculateNextDueDate,
  FREQUENCY_CYCLE_DAYS,
} from "../common/recurrence";
import { parseYMD } from "../common/ymd-calendar";
import { expandOccurrenceSlots } from "../common/scheduled-occurrences";
import { addDaysYMD } from "../common/date-utils";
import { billKey } from "./keys.util";
import {
  groupBy,
  mostCommon,
  normalizePayeeText,
  payeeKeyOf,
} from "./series.util";
import type { BillSuggestion, HistoryRow } from "./suggestions.types";

/** An active schedule, as far as deciding it already covers a series needs. */
export interface CoveringSchedule {
  accountId: string;
  payeeId: string | null;
  payeeName: string | null;
  name: string;
  amount: number;
}

const SAMPLE_COUNT = 5;

const signOf = (amount: number): -1 | 1 => (amount < 0 ? -1 : 1);

function isCovered(
  row: HistoryRow,
  schedules: readonly CoveringSchedule[],
): boolean {
  const name = normalizePayeeText(row.payeeName);
  return schedules.some(
    (s) =>
      s.accountId === row.accountId &&
      signOf(s.amount) === signOf(row.amount) &&
      ((row.payeeId !== null && s.payeeId === row.payeeId) ||
        (name !== "" &&
          [s.payeeName, s.name].some((n) => normalizePayeeText(n) === name))),
  );
}

/** The app's twice-monthly schedule is the 15th and the month end, no other days. */
function isMidAndEndOfMonth(dates: readonly string[]): boolean {
  return dates.every((date) => {
    const { d } = parseYMD(date);
    return (d >= 13 && d <= 17) || d >= 28;
  });
}

/**
 * Regular payments and deposits no active schedule covers. Pure: transfers are
 * left out, a series is one account, payee, currency and direction, and one
 * more than half a cycle overdue is taken to have stopped.
 */
export function detectBills(
  rows: readonly HistoryRow[],
  schedules: readonly CoveringSchedule[],
  categoryNames: ReadonlyMap<string, string>,
  today: string,
): BillSuggestion[] {
  const eligible = rows.filter(
    (r) => !r.isTransfer && r.amount !== 0 && r.date <= today,
  );
  const series = groupBy(eligible, (r) => {
    const payee = payeeKeyOf(r);
    return payee === null
      ? null
      : `bill|${r.accountId}|${payee}|${r.currencyCode}|${signOf(r.amount)}`;
  });

  const found: BillSuggestion[] = [];
  for (const group of series.values()) {
    const ordered = [...group].sort((a, b) => a.date.localeCompare(b.date));
    // Two payments on one day are one occurrence of a cadence.
    const dates = [...new Set(ordered.map((r) => r.date))];
    const frequency = classifyCadence(dates);
    if (!frequency) continue;
    if (dates.length < (frequency === "YEARLY" ? 2 : 3)) continue;

    const last = ordered[ordered.length - 1];
    const overdue = dayNumber(today) - dayNumber(last.date);
    if (overdue > FREQUENCY_CYCLE_DAYS[frequency] * 1.5) continue;
    if (isCovered(last, schedules)) continue;

    if (frequency === "SEMIMONTHLY" && !isMidAndEndOfMonth(dates)) continue;
    // A short month pulls a payment early, so the day the series keeps is the
    // latest one it has recently reached.
    const recent = dates.slice(-6);
    const anchor = Math.max(...recent.map((d) => parseYMD(d).d));
    const anchorDate = recent.find((d) => parseYMD(d).d === anchor) as string;
    // The shared expander walks a series that is already overdue up to today.
    const [next] = expandOccurrenceSlots(
      {
        frequency,
        nextDueDate: calculateNextDueDate(last.date, frequency, anchor),
        startDate: anchorDate,
      },
      [],
      {
        from: today,
        through: addDaysYMD(
          today,
          Math.ceil(FREQUENCY_CYCLE_DAYS[frequency] * 2),
        ),
        maxOccurrences: 1,
      },
    );
    if (!next) continue;
    const categoryId =
      mostCommon(ordered.map((r) => r.categoryId))?.value ?? null;
    const fields = {
      accountId: last.accountId,
      payeeId: last.payeeId,
      payeeName: last.payeeName ?? "",
      currencyCode: last.currencyCode,
      amount: last.amount,
    };
    found.push({
      key: billKey(fields),
      accountId: last.accountId,
      accountName: last.accountName,
      payeeId: last.payeeId,
      payeeName: last.payeeName ?? "",
      categoryId,
      categoryName: categoryId ? (categoryNames.get(categoryId) ?? null) : null,
      currencyCode: last.currencyCode,
      amount: last.amount,
      amountVaries: ordered.some((r) => r.amount !== last.amount),
      frequency,
      nextDueDate: next.dueDate,
      occurrences: dates.length,
      lastDate: last.date,
      samples: ordered
        .slice(-SAMPLE_COUNT)
        .map((r) => ({ date: r.date, amount: r.amount })),
    });
  }
  return found.sort(
    (a, b) =>
      a.nextDueDate.localeCompare(b.nextDueDate) || a.key.localeCompare(b.key),
  );
}
