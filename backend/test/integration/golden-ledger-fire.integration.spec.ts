import {
  defaultAgePension,
  defaultFireInputs,
  defaultFirePerson,
} from "@/fire/fire-defaults";
import { projectFire } from "@/fire/fire-projection";
import type { FireInputs, FireYearRow } from "@/fire/fire-types";
import { readFixture } from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 4 and 4b (FIRE planner): the projection engine's
 * figures for two scenarios against answer sheets worked by hand from
 * docs/specs/fire-projection.md (and, for the first, Beagle's own
 * spreadsheet). The engine is pure, so no database is involved; the inputs are
 * the fixture's, completed with the planner's defaults.
 */

interface FireLedger {
  projectionStartYear: number;
  inputs: Record<string, unknown> & { people: Record<string, unknown>[] };
}

interface CoupleExpected {
  realRates: { accumulation: number; bridge: number; retirement: number };
  preservationYear: number;
  fire: { year: number; ageAlex: number; ageSam: number };
  years: {
    year: number;
    nonSuperStart: number;
    superStart: number;
    bridgeRequired: number;
    superRequired: number;
    superAtPreservation: number;
    bridgeOk: boolean;
    superOk: boolean;
    combinedOk: boolean;
  }[];
}

interface OptionExpected {
  realRates: Record<
    "accumulation" | "bridge" | "retirement",
    { value: number }
  >;
  preservation: { year: number };
  superAtPreservationIfFireIn2034: { value: number };
  fire: { engineYear: number; ageAtFire: number };
  year2024: {
    salarySacrifice: number;
    incomeTax: number;
  };
}

/** A fixture note in place of a structured default ("off", "default, not reached") means the default. */
function structured(inputs: FireLedger["inputs"]) {
  return Object.fromEntries(
    Object.entries(inputs).filter(
      ([key, value]) =>
        !(
          ["medicareLevySurcharge", "division293"].includes(key) &&
          typeof value === "string"
        ),
    ),
  );
}

/** The engine keeps four decimals; the sheet is worked in cents. */
const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * The rules the spreadsheet's worked example is run under (spec section 7):
 * super earnings untaxed, the 50% discount throughout, no Age Pension. The
 * planner's newer defaults apply all three, so this case turns them off.
 */
const SPREADSHEET_RULES: Partial<FireInputs> = {
  superAccumulationTaxRate: 0,
  capitalGains: { indexationFrom2027: false, minimumTaxRate: 0.3 },
  agePension: { ...defaultAgePension(), applies: false },
};

function inputsOf(
  ledger: FireLedger,
  rules: Partial<FireInputs> = {},
): FireInputs {
  const base = defaultFireInputs();
  return {
    ...base,
    ...rules,
    ...structured(ledger.inputs),
    people: ledger.inputs.people.map((p) => ({
      ...defaultFirePerson(String(p.name)),
      ...p,
    })),
  } as FireInputs;
}

const row = (rows: FireYearRow[], year: number) =>
  rows.find((r) => r.year === year)!;

/**
 * Step 2: super earnings taxed at the planner's default 15% until pension
 * phase, with the capital gains rules and the Age Pension still off. Only the
 * accumulation tax of the three new default rules is covered here.
 */
const SUPER_EARNINGS_TAX_RULES: Partial<FireInputs> = {
  capitalGains: { indexationFrom2027: false, minimumTaxRate: 0.3 },
  agePension: { ...defaultAgePension(), applies: false },
};

describe.each([
  ["slice 4b: FIRE planner, a couple", "couple", "couple", SPREADSHEET_RULES],
  [
    "slice 4c: FIRE planner, a couple whose second super opens at 67",
    "couple-late",
    "couple-late",
    SPREADSHEET_RULES,
  ],
  [
    "slice 4d: FIRE planner, a couple with super earnings taxed at 15%",
    "couple",
    "couple-supertax",
    SUPER_EARNINGS_TAX_RULES,
  ],
])("golden ledger, %s", (_label, ledgerName, expectedName, rules) => {
  const ledger = readFixture<FireLedger>(`ledger-fire-${ledgerName}.json`);
  const expected = readFixture<CoupleExpected>(
    `expected-fire-${expectedName}.json`,
  );
  const projection = projectFire(
    inputsOf(ledger, rules),
    ledger.projectionStartYear,
  );

  it("the real growth rates are the sheet's", () => {
    for (const phase of ["accumulation", "bridge", "retirement"] as const) {
      expect(projection.summary.realRates[phase]).toBeCloseTo(
        expected.realRates[phase],
        6,
      );
    }
  });

  it("FIRE lands in the sheet's year, at the sheet's ages, and preservation in its year", () => {
    expect({
      year: projection.summary.fireYear,
      preservationYear: projection.summary.preservationYear,
    }).toEqual({
      year: expected.fire.year,
      preservationYear: expected.preservationYear,
    });
    const fire = row(projection.years, expected.fire.year);
    expect(fire.ages).toEqual([expected.fire.ageAlex, expected.fire.ageSam]);
  });

  it.each(expected.years.map((y) => [y.year, y] as const))(
    "%i: balances, requirements and tests are the sheet's, to the cent",
    (year, want) => {
      const got = row(projection.years, year);
      expect({
        year,
        nonSuperStart: cents(got.nonSuperStart),
        superStart: cents(got.superStart),
        bridgeRequired: cents(got.bridgeRequired),
        superRequired: cents(got.superRequired),
        superAtPreservation: cents(got.superAtPreservation),
        bridgeOk: got.bridgeOk,
        superOk: got.superOk,
        combinedOk: got.combinedOk,
      }).toEqual({
        year,
        nonSuperStart: want.nonSuperStart,
        superStart: want.superStart,
        bridgeRequired: want.bridgeRequired,
        superRequired: want.superRequired,
        superAtPreservation: want.superAtPreservation,
        bridgeOk: want.bridgeOk,
        superOk: want.superOk,
        combinedOk: want.combinedOk,
      });
    },
  );
});

describe("golden ledger, slice 4: FIRE planner, the spreadsheet's Option 1", () => {
  const ledger = readFixture<FireLedger>("ledger-fire.json");
  const expected = readFixture<OptionExpected>("expected-fire.json");
  const projection = projectFire(
    inputsOf(ledger, SPREADSHEET_RULES),
    ledger.projectionStartYear,
  );

  it("the real growth rates and the preservation year are the sheet's", () => {
    for (const phase of ["accumulation", "bridge", "retirement"] as const) {
      expect(projection.summary.realRates[phase]).toBeCloseTo(
        expected.realRates[phase].value,
        6,
      );
    }
    expect(projection.summary.preservationYear).toBe(
      expected.preservation.year,
    );
  });

  it("FIRE lands in 2035 at 57", () => {
    expect({
      year: projection.summary.fireYear,
      age: projection.summary.ageAtFire,
    }).toEqual({
      year: expected.fire.engineYear,
      age: expected.fire.ageAtFire,
    });
  });

  it("super at preservation if retiring in 2034 is the spreadsheet's 427,994", () => {
    const got = row(projection.years, 2034).superAtPreservation;
    expect(Math.round(got)).toBe(
      expected.superAtPreservationIfFireIn2034.value,
    );
  });

  it("2024: the salary sacrifice is capped and the tax is the sheet's", () => {
    const got = row(projection.years, 2024);
    expect({
      salarySacrifice: got.salarySacrifice,
      incomeTax: got.incomeTax,
    }).toEqual({
      salarySacrifice: expected.year2024.salarySacrifice,
      incomeTax: expected.year2024.incomeTax,
    });
  });
});

/**
 * Step 2b: the couple under every default rule, so the Age Pension is inside
 * the required-sum search (docs/specs/fire-projection.md, section 3). The sheet
 * is worked from the spec before the engine, for the retirement test's two sums
 * only. lastsOk, the year-by-year run of the retired years, has no independent
 * figure yet, so the FIRE year is held only to be no earlier than the sums allow.
 */
describe("golden ledger, slice 4e: FIRE planner, the couple under the default rules", () => {
  interface PensionExpected {
    preservationYear: number;
    earliestFireYearBySums: number;
    years: {
      year: number;
      nonSuperStart: number;
      superStart: number;
      bridgeRequired: number;
      superRequired: number;
      superAtPreservation: number;
      bridgeOk: boolean;
      superOk: boolean;
      combinedOk: boolean;
    }[];
  }
  const ledger = readFixture<FireLedger>("ledger-fire-couple.json");
  const expected = readFixture<PensionExpected>(
    "expected-fire-couple-pension.json",
  );
  const projection = projectFire(
    inputsOf(ledger, {}),
    ledger.projectionStartYear,
  );

  it("FIRE is no earlier than the two sums allow, and preservation is the sheet's", () => {
    expect(projection.summary.preservationYear).toBe(expected.preservationYear);
    expect(projection.summary.fireYear).toBeGreaterThanOrEqual(
      expected.earliestFireYearBySums,
    );
  });

  it.each(expected.years.map((y) => [y.year, y] as const))(
    "%i: balances, requirements and the two sums are the sheet's, to the cent",
    (year, want) => {
      const got = row(projection.years, year);
      expect({
        nonSuperStart: cents(got.nonSuperStart),
        superStart: cents(got.superStart),
        bridgeRequired: cents(got.bridgeRequired),
        superRequired: cents(got.superRequired),
        superAtPreservation: cents(got.superAtPreservation),
        bridgeOk: got.bridgeOk,
        superOk: got.superOk,
        combinedOk: got.combinedOk,
      }).toEqual({
        nonSuperStart: want.nonSuperStart,
        superStart: want.superStart,
        bridgeRequired: want.bridgeRequired,
        superRequired: want.superRequired,
        superAtPreservation: want.superAtPreservation,
        bridgeOk: want.bridgeOk,
        superOk: want.superOk,
        combinedOk: want.combinedOk,
      });
    },
  );
});
