import { daysBetweenYMD } from "../common/date-utils";

/** How far either side of the kept row a duplicate may be dated. */
export const DUPLICATE_WINDOW_DAYS = 5;

export interface DuplicateRow {
  id: string;
  date: string;
  amount: number;
  payeeName: string | null;
}

/** Closest first: by amount, then date, then same payee. */
export function rankDuplicates<T extends DuplicateRow>(
  kept: DuplicateRow,
  rows: readonly T[],
): T[] {
  const payee = (name: string | null) => name?.trim().toLowerCase() ?? "";
  const score = (row: DuplicateRow) => [
    Math.abs(row.amount - kept.amount),
    Math.abs(daysBetweenYMD(kept.date, row.date)),
    payee(row.payeeName) === payee(kept.payeeName) ? 0 : 1,
  ];
  return [...rows].sort((a, b) => {
    const [x, y] = [score(a), score(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}
