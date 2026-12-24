import { createHash } from "crypto";
import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";

/**
 * The golden ledger's answer sheets are hand-derived, and a figure typed in
 * to make a failing check pass would turn the check into a copy of the app
 * (docs/future-plans/golden-ledger-regression.md, task G6). Each
 * `expected*.json` has its checksum recorded in `DERIVATIONS.md`, the file that
 * holds the working, so a change to a sheet is also a change to the derivation
 * in the same diff, where a reviewer reads both. The guard cannot judge the
 * working; it makes sure it is looked at.
 */

const DIR = join(__dirname, "..", "..", "test", "fixtures", "golden-ledger");
const DERIVATIONS = join(DIR, "DERIVATIONS.md");

function checksum(file: string): string {
  return createHash("sha256")
    .update(readFileSync(join(DIR, file)))
    .digest("hex")
    .slice(0, 16);
}

function recordedChecksums(): Map<string, string> {
  const recorded = new Map<string, string>();
  const row = /^\|\s*(expected[\w.-]*\.json)\s*\|\s*([0-9a-f]{16})\s*\|\s*$/;
  for (const line of readFileSync(DERIVATIONS, "utf8").split("\n")) {
    const match = row.exec(line);
    if (match) recorded.set(match[1], match[2]);
  }
  return recorded;
}

describe("golden ledger answer sheets", () => {
  const sheets = readdirSync(DIR)
    .filter((name) => /^expected[\w.-]*\.json$/.test(name))
    .sort();
  const recorded = recordedChecksums();

  it("finds the answer sheets and the derivations file", () => {
    expect(existsSync(DERIVATIONS)).toBe(true);
    expect(sheets.length).toBeGreaterThan(0);
  });

  it.each(sheets)("%s has a recorded checksum that matches", (name) => {
    const actual = checksum(name);
    expect(recorded.get(name)).toBeDefined();
    if (recorded.get(name) !== actual) {
      throw new Error(
        `${name} changed (now ${actual}, recorded ${recorded.get(name)}). ` +
          `Update the derivation for that slice in DERIVATIONS.md and replace the checksum on its row in the same commit; do not copy the app's figure in.`,
      );
    }
  });

  it("records no checksum for a sheet that no longer exists", () => {
    for (const name of recorded.keys()) {
      expect(sheets).toContain(name);
    }
  });
});
