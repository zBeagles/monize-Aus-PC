import { parseCsvRows } from "../../import/csv-parser";
import { isCalendarDate } from "../../common/validators/is-calendar-date.validator";
import { FIAT_MONEY_DECIMALS, moneyUnits } from "../../common/round.util";

/**
 * Reading the CSV of a PayPal or Amazon export: the one RFC 4180 reader of the
 * codebase (`parseCsvRows`), header names matched without regard to case or
 * surrounding space, amounts as 1/10000 units and dates as `YYYY-MM-DD`. Pure.
 */

/** One data row, by header name (lower-cased, trimmed). */
export type ExportCsvRow = ReadonlyMap<string, string>;

export interface ExportCsvTable {
  headers: string[];
  rows: ExportCsvRow[];
}

const BOM = "\uFEFF";

export function readExportCsv(text: string): ExportCsvTable {
  const content = text.startsWith(BOM) ? text.slice(1) : text;
  const records = parseCsvRows(content, ",");
  if (records.length === 0) return { headers: [], rows: [] };
  const headers = records[0].map((name) => name.trim().toLowerCase());
  const rows = records.slice(1).map((fields) => {
    const row = new Map<string, string>();
    headers.forEach((name, index) => {
      if (!row.has(name)) row.set(name, (fields[index] ?? "").trim());
    });
    return row;
  });
  return { headers, rows };
}

/** True when every name is a header of the table. */
export function hasHeaders(
  table: ExportCsvTable,
  names: readonly string[],
): boolean {
  return names.every((name) => table.headers.includes(name));
}

/** The first of `names` the row has a non-empty value for, else "". */
export function cell(row: ExportCsvRow, ...names: string[]): string {
  for (const name of names) {
    const value = row.get(name);
    if (value !== undefined && value !== "") return value;
  }
  return "";
}

/**
 * An amount as signed 1/10000 units: digits with an optional sign and point,
 * thousands commas allowed (`1,234.56`), an optional currency code or symbol
 * around it. Null when it is not a number.
 */
export function parseExportAmount(text: string): number | null {
  const cleaned = text
    .replace(/[A-Za-z$€£¥\s]/g, "")
    .replace(/^\((.*)\)$/, "-$1");
  if (!/^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(cleaned)) return null;
  const plain = cleaned.replace(/,/g, "");
  if (plain === "" || plain === "-" || plain === "+" || plain === ".") {
    return null;
  }
  const value = Number(plain);
  return Number.isFinite(value) ? moneyUnits(value, FIAT_MONEY_DECIMALS) : null;
}

/** Which of a slash date's first two parts is the day. */
export type DayOrder = "dmy" | "mdy";

const SLASH_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/**
 * The day order of a file's slash dates: day first when any first part is
 * above 12, month first when any second part is, else day first (an
 * Australian export writes `dd/mm/yyyy`).
 */
export function detectDayOrder(values: readonly string[]): DayOrder {
  for (const value of values) {
    const parts = SLASH_DATE.exec(value.trim());
    if (!parts) continue;
    if (Number(parts[1]) > 12) return "dmy";
    if (Number(parts[2]) > 12) return "mdy";
  }
  return "dmy";
}

/**
 * A date as `YYYY-MM-DD`: an ISO date (a time after it is dropped) or a slash
 * date in the file's day order. Null when it is not a real calendar date.
 */
export function parseExportDate(text: string, order: DayOrder): string | null {
  const value = text.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$/.exec(value);
  if (iso) return isCalendarDate(iso[1]) ? iso[1] : null;
  const parts = SLASH_DATE.exec(value);
  if (!parts) return null;
  const [day, month] =
    order === "dmy" ? [parts[1], parts[2]] : [parts[2], parts[1]];
  const ymd = `${parts[3]}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isCalendarDate(ymd) ? ymd : null;
}

/** A currency code as three upper-case letters, else null. */
export function parseCurrencyCode(text: string): string | null {
  const code = text.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/** Units as the plain decimal a person reads in a summary line (`29.99`). */
export function unitsText(units: number): string {
  const sign = units < 0 ? "-" : "";
  const abs = Math.abs(units);
  const whole = Math.floor(abs / 10_000);
  const fraction = String(abs % 10_000).padStart(4, "0");
  const trimmed = fraction.endsWith("00") ? fraction.slice(0, 2) : fraction;
  return `${sign}${whole}.${trimmed}`;
}
