import type { HistoryRow } from "./suggestions.types";

/** Payee text as one series key: case, spacing, numbers and references ignored. */
export function normalizePayeeText(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "" && !/\d/.test(word))
    .join(" ");
}

/** The payee a row belongs to: its record, else its cleaned text. */
export function payeeKeyOf(row: HistoryRow): string | null {
  if (row.payeeId) return `p:${row.payeeId}`;
  const text = normalizePayeeText(row.payeeName);
  return text ? `t:${text}` : null;
}

export function groupBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string | null,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (key === null) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** The most frequent non-null value, and how many of the items carry it. */
export function mostCommon<T>(
  values: readonly (T | null)[],
): { value: T; count: number } | null {
  const counts = new Map<T, number>();
  for (const value of values) {
    if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let best: { value: T; count: number } | null = null;
  for (const [value, count] of counts) {
    if (!best || count > best.count) best = { value, count };
  }
  return best;
}

const MIN_MATCH_TEXT = 4;

/**
 * The longest case-insensitive start every text shares, cut at a word end. A
 * rule matching `startsWith` on it reaches every row it was built from. Null
 * when what they share is too short to identify anything.
 */
export function commonStartText(texts: readonly string[]): string | null {
  if (texts.length === 0) return null;
  const trimmed = texts.map((t) => t.trim());
  const first = trimmed[0];
  let length = first.length;
  for (const text of trimmed.slice(1)) {
    let i = 0;
    while (
      i < length &&
      i < text.length &&
      text[i].toLowerCase() === first[i].toLowerCase()
    ) {
      i += 1;
    }
    length = i;
  }
  const cutsAWord = trimmed.some(
    (t) => t.length > length && !/\s/.test(t[length]),
  );
  let shared = first.slice(0, length);
  if (cutsAWord && !/\s$/.test(shared)) {
    const space = shared.lastIndexOf(" ");
    if (space > 0) shared = shared.slice(0, space);
  }
  shared = shared.trim();
  return shared.length >= MIN_MATCH_TEXT ? shared : null;
}
