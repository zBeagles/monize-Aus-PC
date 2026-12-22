import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import {
  LineSet,
  LOADING_LINES_FILE,
  nextLineSet,
  serializeLineSet,
} from "./loading-lines";

/**
 * Takes this launch's turn: returns the set to show and records it. Best
 * effort both ways, because a decorative line must never stop a start-up.
 * Synchronous so the set is settled before the splash's first boot step.
 */
export function takeLineSet(profileDir: string): LineSet {
  const path = join(profileDir, LOADING_LINES_FILE);
  let text: string | null = null;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    // No file yet, or unreadable: start with the feature lines.
  }
  const set = nextLineSet(text);
  try {
    mkdirSync(profileDir, { recursive: true });
    writeFileSync(path, serializeLineSet(set), "utf8");
  } catch {
    // The next launch repeats this set.
  }
  return set;
}
