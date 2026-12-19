import { describe, it, expect } from "vitest";
import { fireInputsFixture } from "@/components/fire/fire-fixtures";
import {
  FIRE_FILE_FORMAT,
  FireFileError,
  buildFireScenarioFile,
  parseFireScenarioFile,
} from "./fire-file";

const reasonOf = (text: string) => {
  try {
    parseFireScenarioFile(text);
  } catch (e) {
    return (e as FireFileError).reason;
  }
  return null;
};

describe("fire scenario file", () => {
  it("round-trips a name and its inputs", () => {
    const inputs = fireInputsFixture();
    const text = JSON.stringify(buildFireScenarioFile("  Option 2 ", inputs));
    expect(parseFireScenarioFile(text)).toEqual({ name: "Option 2", inputs });
  });

  it("refuses text that is not JSON, another JSON file, or a newer version", () => {
    expect(reasonOf("nope")).toBe("notJson");
    expect(reasonOf('{"a":1}')).toBe("notScenario");
    expect(reasonOf("[]")).toBe("notScenario");
    const newer = {
      ...buildFireScenarioFile("x", fireInputsFixture()),
      version: 99,
    };
    expect(reasonOf(JSON.stringify(newer))).toBe("newerVersion");
  });

  it("refuses inputs that are malformed", () => {
    const base = buildFireScenarioFile("x", fireInputsFixture());
    expect(
      reasonOf(
        JSON.stringify({ ...base, inputs: { ...base.inputs, people: [] } }),
      ),
    ).toBe("invalidInputs");
    expect(
      reasonOf(
        JSON.stringify({ ...base, inputs: { ...base.inputs, returnMix: {} } }),
      ),
    ).toBe("invalidInputs");
    expect(
      reasonOf(
        JSON.stringify({ format: FIRE_FILE_FORMAT, version: 1, inputs: 5 }),
      ),
    ).toBe("invalidInputs");
  });

  it("refuses an oversized file", () => {
    expect(reasonOf(" ".repeat(1024 * 1024 + 1))).toBe("tooLarge");
  });
});
