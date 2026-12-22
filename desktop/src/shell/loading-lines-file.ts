import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname } from "path";
import { LineSet, nextLineSet, serializeLineSet } from "./loading-lines";

/**
 * Takes this launch's turn: returns the set to show and records it. Best
 * effort both ways, because a decorative line must never stop a start-up.
 * Synchronous so the set is settled before the splash's first boot step.
 */
export function takeLineSet(path: string): LineSet {
  let text: string | null = null;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    // No file yet, or unreadable: start with the feature lines.
  }
  const set = nextLineSet(text);
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, serializeLineSet(set), "utf8");
  } catch {
    // The next launch repeats this set.
  }
  return set;
}
