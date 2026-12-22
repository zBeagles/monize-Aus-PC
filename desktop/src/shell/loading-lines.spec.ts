import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  createLinePicker,
  linesFor,
  nextLineSet,
  serializeLineSet,
} from "./loading-lines";
import { takeLineSet } from "./loading-lines-file";
import { AUSSIE_LINES, FEATURE_LINES } from "./strings";

describe("loading lines", () => {
  it("takes turns between the two sets", () => {
    expect(nextLineSet(null)).toBe("features");
    expect(nextLineSet(serializeLineSet("features"))).toBe("aussie");
    expect(nextLineSet(serializeLineSet("aussie"))).toBe("features");
    expect(nextLineSet("not json")).toBe("features");
    expect(nextLineSet("null")).toBe("features");
  });

  it("alternates across launches through the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "lines-"));
    const file = join(dir, "shell", "loading-lines.json");
    try {
      expect(takeLineSet(file)).toBe("features");
      expect(takeLineSet(file)).toBe("aussie");
      expect(takeLineSet(file)).toBe("features");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still picks a set when the file cannot be written", () => {
    const dir = mkdtempSync(join(tmpdir(), "lines-"));
    const blocker = join(dir, "blocker");
    writeFileSync(blocker, "");
    try {
      expect(takeLineSet(join(blocker, "loading-lines.json"))).toBe("features");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("uses every line once before repeating", () => {
    const pick = createLinePicker(FEATURE_LINES, () => 0.5);
    const drawn = FEATURE_LINES.map(() => pick());
    expect(new Set(drawn)).toEqual(new Set(FEATURE_LINES));
    expect(FEATURE_LINES).toContain(pick());
  });

  it("copes with the ends of the random range", () => {
    expect(createLinePicker(AUSSIE_LINES, () => 0)()).toBe(AUSSIE_LINES[0]);
    expect(createLinePicker(AUSSIE_LINES, () => 0.999999)()).toBe(
      AUSSIE_LINES[AUSSIE_LINES.length - 1],
    );
  });

  it("offers distinct lines, none shared between the sets", () => {
    const all = [...linesFor("features"), ...linesFor("aussie")];
    expect(new Set(all).size).toBe(all.length);
  });
});
