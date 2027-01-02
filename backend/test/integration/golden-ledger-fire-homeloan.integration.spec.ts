import { createFireModel } from "@/fire/fire-model";
import { openingState } from "@/fire/fire-year-flows";
import { defaultFireInputs } from "@/fire/fire-defaults";
import { readFixture } from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 4f: a Monize home loan inside the FIRE projection
 * (`docs/specs/fire-projection.md` section 4e). The yearly repayments and the
 * earnings on money that offsets the loan, against figures worked by hand in
 * DERIVATIONS.md from the spec's sentence. Pure functions, no database.
 */
interface Expected {
  loan: {
    balance: number;
    annualRate: number;
    repayment: number;
    periodsPerYear: number;
  };
  startYear: number;
  withOffsetAndInflation: {
    offsetBalance: number;
    inflationRate: number;
    repaidInTodaysDollars: Record<string, number>;
  };
  noOffsetNoInflation: {
    offsetBalance: number;
    inflationRate: number;
    repaid: Record<string, number>;
  };
  offsetNoInflation: {
    offsetBalance: number;
    inflationRate: number;
    repaid: Record<string, number>;
  };
  offsetMoneyInPlan: {
    offsetBalance: number;
    offsetInPlan: number;
    moneyOutsideSuper: number;
    growthRate: number;
    earningsInFirstYear: number;
  };
}

describe("golden ledger, slice 4f: FIRE with a Monize home loan", () => {
  const expected = readFixture<Expected>("expected-fire-homeloan.json");
  const { loan, startYear } = expected;

  const model = (
    offsetBalance: number,
    inflationRate: number,
    offsetInPlan?: number[],
  ) =>
    createFireModel(
      {
        ...defaultFireInputs(),
        inflationRate,
        homeLoans: [
          {
            id: "loan",
            name: "Home",
            balance: loan.balance,
            interestRate: loan.annualRate,
            offsetBalance,
            offsetInPlan,
            repayment: loan.repayment,
            periodsPerYear: loan.periodsPerYear,
          },
        ],
      },
      startYear,
    );

  const cases: [string, number, number, Record<string, number>][] = [
    [
      "offset and 3% inflation",
      expected.withOffsetAndInflation.offsetBalance,
      expected.withOffsetAndInflation.inflationRate,
      expected.withOffsetAndInflation.repaidInTodaysDollars,
    ],
    [
      "no offset, no inflation",
      expected.noOffsetNoInflation.offsetBalance,
      expected.noOffsetNoInflation.inflationRate,
      expected.noOffsetNoInflation.repaid,
    ],
    [
      "offset, no inflation",
      expected.offsetNoInflation.offsetBalance,
      expected.offsetNoInflation.inflationRate,
      expected.offsetNoInflation.repaid,
    ],
  ];

  it.each(cases)(
    "%s: each year's repayments",
    (_name, offset, inflation, years) => {
      const m = model(offset, inflation);
      for (const [year, repaid] of Object.entries(years)) {
        expect({ year, repaid: m.mortgageFor(Number(year)) }).toEqual({
          year,
          repaid: expect.closeTo(repaid, 2),
        });
      }
    },
  );

  it("money offsetting the loan earns nothing", () => {
    const o = expected.offsetMoneyInPlan;
    const m = model(o.offsetBalance, 0, [o.offsetInPlan]);
    const state = openingState(m.inputs);
    state.nonSuper = [o.moneyOutsideSuper];
    const flows = m.step(state, startYear, null, { growth: o.growthRate });
    const earned = flows.investmentGrowth - flows.people[0].invested * 0.05;
    expect(earned).toBeCloseTo(o.earningsInFirstYear, 2);
  });
});
