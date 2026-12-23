import { AUSSIE_LINES, FEATURE_LINES } from "./strings";

/**
 * Which loading lines a start-up shows. The two sets take turns: what this
 * launch used is kept in a small file in the shell's profile folder, so the
 * next one picks the other. Everything here is pure; the file is read and
 * written by `loading-lines-file.ts`.
 */

export const LOADING_LINES_FILE = "loading-lines.json";

export type LineSet = "features" | "aussie";

/** `null` (no file) or anything unreadable starts with the feature lines. */
export function nextLineSet(text: string | null): LineSet {
  if (text === null) return "features";
  try {
    const data: unknown = JSON.parse(text);
    const last = (data as { last?: unknown } | null)?.last;
    return last === "features" ? "aussie" : "features";
  } catch {
    return "features";
  }
}

export function serializeLineSet(set: LineSet): string {
  return `${JSON.stringify({ version: 1, last: set })}\n`;
}

export function linesFor(set: LineSet): readonly string[] {
  return set === "aussie" ? AUSSIE_LINES : FEATURE_LINES;
}

/**
 * Draws lines at random without repeating one until all have been used.
 * `random` is injectable so tests are exact.
 */
export function createLinePicker(
  lines: readonly string[],
  random: () => number = Math.random,
): () => string {
  let remaining: readonly string[] = [];
  return () => {
    const pool = remaining.length === 0 ? lines : remaining;
    const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    const line = pool[index];
    remaining = pool.filter((_, i) => i !== index);
    return line;
  };
}
