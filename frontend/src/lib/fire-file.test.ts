import type { Account } from "@/types/account";
import { describe, it, expect } from "vitest";
import { fireInputsFixture } from "@/components/fire/fire-fixtures";
import {
  FIRE_FILE_FORMAT,
  FireFileError,
  buildFireScenarioFile,
  matchFileAccounts,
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
    expect(parseFireScenarioFile(text)).toEqual({ name: "Option 2", inputs, accounts: [] });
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

  describe("picked accounts", () => {
    const acct = (id: string, name: string) => ({ id, name }) as Account;
    const withPicks = (nonSuper: string[], sup: string[]) => {
      const base = fireInputsFixture();
      return {
        ...base,
        people: [
          {
            ...base.people[0],
            nonSuperAccountIds: nonSuper,
            superAccountIds: sup,
          },
        ],
      };
    };

    it("writes the picked accounts names into the file and reads them back", () => {
      const inputs = withPicks(["a1"], ["a2"]);
      const file = buildFireScenarioFile("x", inputs, [
        acct("a1", "Shares"),
        acct("a2", "Super"),
        acct("a3", "Other"),
      ]);
      expect(file.accounts).toEqual([
        { id: "a1", name: "Shares" },
        { id: "a2", name: "Super" },
      ]);
      expect(parseFireScenarioFile(JSON.stringify(file)).accounts).toEqual(
        file.accounts,
      );
    });

    it("keeps an id that exists, maps one that does not by its name, and names the rest", () => {
      const inputs = withPicks(["a1", "gone"], ["old", "nameless"]);
      const result = matchFileAccounts(
        inputs,
        [
          { id: "gone", name: "Missing Fund" },
          { id: "old", name: "my super" },
        ],
        [acct("a1", "Shares"), acct("n2", "My Super")],
      );
      const person = result.inputs.people[0];
      expect(person.nonSuperAccountIds).toEqual(["a1"]);
      expect(person.superAccountIds).toEqual(["n2"]);
      expect(result.unmatched).toEqual(["Missing Fund", "nameless"]);
    });

    it("matches the accounts picked for the Age Pension too", () => {
      const base = withPicks(["a1"], []);
      const inputs = {
        ...base,
        agePension: {
          ...base.agePension!,
          homeAccountId: "h-old",
          exemptAccountIds: ["gone"],
          otherAssetAccountIds: ["car"],
        },
      };
      const result = matchFileAccounts(
        inputs,
        [
          { id: "h-old", name: "House" },
          { id: "gone", name: "Funeral bond" },
        ],
        [acct("a1", "Shares"), acct("h-new", "House"), acct("car", "Car")],
      );
      expect(result.inputs.agePension).toMatchObject({
        homeAccountId: "h-new",
        exemptAccountIds: [],
        otherAssetAccountIds: ["car"],
      });
      expect(result.unmatched).toEqual(["Funeral bond"]);
      expect(
        buildFireScenarioFile("x", inputs, [acct("car", "Car")]).accounts,
      ).toEqual([{ id: "car", name: "Car" }]);
    });

    it("does not guess between two accounts with the same name", () => {
      const result = matchFileAccounts(
        withPicks(["x"], []),
        [{ id: "x", name: "Dup" }],
        [acct("1", "Dup"), acct("2", "Dup")],
      );
      expect(result.inputs.people[0].nonSuperAccountIds).toEqual([]);
      expect(result.unmatched).toEqual(["Dup"]);
    });
  });
});
