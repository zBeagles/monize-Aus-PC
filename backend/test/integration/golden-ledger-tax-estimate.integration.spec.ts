import { estimateTax } from "@/tax-estimate/au-tax-estimate";
import { TAX_YEAR_RATES } from "@/tax-estimate/au-tax-rates";
import {
  defaultTaxEstimateInputs,
  type LedgerTaxFigures,
  type TaxEstimateInputs,
  type TaxEstimateLines,
} from "@/tax-estimate/tax-estimate.types";
import { readFixture } from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 8b: the tax bill estimate (`docs/specs/tax-estimate.md`
 * section 5) for made-up people, against lines worked by hand in
 * DERIVATIONS.md from the spec's twelve steps. Pure functions, no database.
 */
interface Scenario {
  name: string;
  year: number;
  scale: number;
  ledger: LedgerTaxFigures;
  inputs: Partial<TaxEstimateInputs>;
  expect: Partial<TaxEstimateLines>;
}

describe("golden ledger, slice 8b: tax estimate", () => {
  const { scenarios } = readFixture<{ scenarios: Scenario[] }>(
    "expected-tax-estimate.json",
  );

  it.each(scenarios.map((s) => [s.name, s] as const))("%s", (_name, s) => {
    const lines = estimateTax(
      s.ledger,
      { ...defaultTaxEstimateInputs(), ...s.inputs },
      TAX_YEAR_RATES[s.year],
      s.scale,
    );
    for (const [line, value] of Object.entries(s.expect)) {
      expect({ line, value: lines[line as keyof TaxEstimateLines] }).toEqual({
        line,
        value: expect.closeTo(value as number, 2),
      });
    }
  });
});
