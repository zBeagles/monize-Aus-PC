import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { TransactionStatus } from "../../transactions/entities/transaction.entity";
import { MnyParserService } from "./mny-parser.service";

/**
 * The Microsoft Money regression files: each `*.expected.json` in
 * `__fixtures__/regression/` names a `.mny` file and the figures Money itself
 * shows for it, and this spec checks that parsing the file reproduces them.
 * Adding a case is adding a JSON file (and its `.mny`); nothing here changes.
 * `__fixtures__/regression/README.md` describes the file format and the
 * Australian regression file to build.
 */
interface RegressionCase {
  description: string;
  /** The `.mny` file, relative to the regression directory. */
  file: string;
  password?: string;
  /** Rows dated after this day are not counted; past the file's last row counts every row. */
  asOf?: string;
  userDefaultCurrency: string;
  baseCurrency?: string;
  /** Account name to the balance Money's account list shows. */
  balances?: Record<string, number>;
  /** Security symbol to the shares Money says are held, summed across accounts. */
  holdings?: Record<string, number>;
  /** Exactly this many rows imported, when set. */
  transactionCount?: number;
  /** At least this many rows imported as VOID, when set. */
  minVoidRows?: number;
  /** Warning codes the import must not raise. */
  forbiddenWarnings?: string[];
}

const REGRESSION_DIR = join(__dirname, "__fixtures__", "regression");

function loadCases(): Array<[string, RegressionCase]> {
  return readdirSync(REGRESSION_DIR)
    .filter((name) => name.endsWith(".expected.json"))
    .sort()
    .map((name) => [
      name.replace(/\.expected\.json$/, ""),
      JSON.parse(
        readFileSync(join(REGRESSION_DIR, name), "utf8"),
      ) as RegressionCase,
    ]);
}

const CASES = loadCases();

describe("Microsoft Money regression files", () => {
  // A harness that finds no case passes while checking nothing.
  it("has at least one case", () => {
    expect(CASES.length).toBeGreaterThan(0);
  });

  describe.each(CASES)("%s", (_name, expected) => {
    const service = new MnyParserService();
    const parse = () =>
      service.parse({
        buffer: readFileSync(join(REGRESSION_DIR, expected.file)),
        password: expected.password,
        userDefaultCurrency: expected.userDefaultCurrency,
        ...(expected.asOf ? { asOf: expected.asOf } : {}),
      });
    let parsed: ReturnType<typeof parse>;
    beforeAll(() => {
      parsed = parse();
    });

    if (expected.baseCurrency !== undefined) {
      it("reads the file's base currency", () => {
        expect(parsed.baseCurrency).toBe(expected.baseCurrency);
      });
    }

    if (expected.balances !== undefined) {
      it("reproduces every account balance Money shows", () => {
        const actual = Object.fromEntries(
          Object.keys(expected.balances ?? {}).map((name) => {
            const account = parsed.accounts.accounts.find(
              (candidate) => candidate.name === name,
            );
            return [
              name,
              account === undefined
                ? "account not found"
                : parsed.expectedBalances.get(account.key),
            ];
          }),
        );
        expect(actual).toEqual(expected.balances);
      });
    }

    if (expected.holdings !== undefined) {
      it("reproduces the shares Money says are held", () => {
        const bySymbol = new Map<string, number>();
        for (const check of parsed.holdingChecks) {
          bySymbol.set(
            check.symbol,
            (bySymbol.get(check.symbol) ?? 0) + check.replayQuantity,
          );
        }
        const actual = Object.fromEntries(
          Object.keys(expected.holdings ?? {}).map((symbol) => [
            symbol,
            bySymbol.get(symbol) ?? "security not found",
          ]),
        );
        expect(actual).toEqual(expected.holdings);
      });
    }

    if (expected.transactionCount !== undefined) {
      it("imports every row", () => {
        expect(parsed.transactions.transactions).toHaveLength(
          expected.transactionCount as number,
        );
      });
    }

    if (expected.minVoidRows !== undefined) {
      it("imports the voided rows as VOID", () => {
        const voids = parsed.transactions.transactions.filter(
          (row) => row.status === TransactionStatus.VOID,
        );
        expect(voids.length).toBeGreaterThanOrEqual(
          expected.minVoidRows as number,
        );
      });
    }

    if (expected.forbiddenWarnings !== undefined) {
      it("raises none of the warnings that mean a figure is wrong", () => {
        const raised = parsed.warnings.map((warning) => warning.code);
        for (const code of expected.forbiddenWarnings ?? []) {
          expect(raised).not.toContain(code);
        }
      });
    }
  });
});
