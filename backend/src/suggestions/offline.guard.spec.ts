import { readdirSync, readFileSync } from "fs";
import { join } from "path";

/**
 * Suggestions must work with no internet (docs/specs/suggestions.md): nothing
 * here may import an AI, provider, lookup or HTTP module, or call `fetch`.
 */
const NETWORK_IMPORT =
  /from\s+"[^"]*(\/ai\/|\/ai-|provider|external-lookups|bank-sync|lookup|axios|https?"|nodemailer)[^"]*"|\bfetch\(/;

describe("suggestions work offline", () => {
  const files = readdirSync(__dirname, {
    recursive: true,
    encoding: "utf8",
  }).filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts"));

  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files)("%s reaches no network module", (file) => {
    expect(readFileSync(join(__dirname, file), "utf8")).not.toMatch(
      NETWORK_IMPORT,
    );
  });
});
