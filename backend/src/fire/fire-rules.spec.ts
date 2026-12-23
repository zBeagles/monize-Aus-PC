import { projectFire } from "./fire-projection";
import {
  defaultAgePension,
  defaultCapitalGains,
  defaultFireInputs,
} from "./fire-defaults";
import { FireInputs, FirePersonInputs } from "./fire-types";

/**
 * The super, capital gains and Age Pension rules inside the projection
 * (docs/specs/fire-projection.md, sections 3 to 4d). Zero inflation and round
 * rates, so each expected figure is worked by hand in the comment beside it.
 */
const NO_PENSION = { ...defaultAgePension(), applies: false };
const ALL_UNREALISED = {
  frankedDividends: 0,
  unfrankedIncome: 0,
  discountedGains: 0,
  undiscountedGains: 0,
  unrealisedGains: 1,
};

function household(
  people: Partial<FirePersonInputs>[],
  rest: Partial<FireInputs> = {},
): FireInputs {
  const base = defaultFireInputs();
  return {
    ...base,
    inflationRate: 0,
    growthRateAccumulation: 0.1,
    growthRateBridge: 0.1,
    growthRateRetirement: 0.1,
    agePension: NO_PENSION,
    returnMix: ALL_UNREALISED,
    people: people.map((p) => ({ ...base.people[0], ...p })),
    ...rest,
  };
}

describe("tax on super earnings by phase", () => {
  it("taxes accumulation at 15% and pension phase at nothing", () => {
    const { years, summary } = projectFire(
      household([
        { birthDate: "1967-01-01", superBalance: 100000, nonSuperBalance: 0 },
      ]),
      2026,
    );
    // Nothing to fund, so retired at once; 59 in 2026, 60 in 2027.
    expect(summary.fireYear).toBe(2026);
    expect(years[0].superGrowthBeforeTax).toBeCloseTo(10000, 2);
    expect(years[0].superEarningsTax).toBeCloseTo(1500, 2);
    expect(years[1].superStart).toBeCloseTo(108500, 2);
    expect(years[1].superEarningsTax).toBe(0);
    // 4% of it, 4,340, is paid out over the year: 106,330 held on average.
    expect(years[1].superGrowth).toBeCloseTo(10633, 2);
  });

  it("keeps taxing what the transfer balance cap holds out, tested once", () => {
    const { years } = projectFire(
      household([{ birthDate: "1966-01-01", superBalance: 1000000 }], {
        transferBalanceCap: 600000,
      }),
      2026,
    );
    // 400,000 stays in accumulation: 40,000 of growth, 6,000 of tax.
    expect(years[0].superEarningsTax).toBeCloseTo(6000, 2);
    // Next year 434,000 is in accumulation; the pension part's growth to
    // 660,000 is not tested against the cap again.
    expect(years[1].superEarningsTax).toBeCloseTo(6510, 2);
  });

  it("draws on accumulation before pension phase", () => {
    const { years } = projectFire(
      household([{ birthDate: "1966-01-01", superBalance: 1000000 }], {
        transferBalanceCap: 600000,
        annualExpenses: 40000,
        growthRateRetirement: 0,
      }),
      2026,
    );
    const later = projectFire(
      household([{ birthDate: "1966-01-01", superBalance: 1000000 }], {
        transferBalanceCap: 600000,
        annualExpenses: 40000,
      }),
      2026,
    ).years[0];
    expect(years[0].superWithdrawals).toBe(40000);
    // The minimum, 4% of 600,000, leaves pension phase; the other 16,000
    // leaves accumulation, which averages 392,000: 39,200 x 15%.
    expect(later.superEarningsTax).toBeCloseTo(5880, 2);
  });

  it("applies the current rules to a scenario saved before they existed", () => {
    const old = household([{ birthDate: "1980-01-01", superBalance: 100000 }]);
    delete old.superAccumulationTaxRate;
    delete old.transferBalanceCap;
    delete old.capitalGains;
    delete old.agePension;
    const { years, summary } = projectFire(old, 2026);
    expect(years[0].superEarningsTax).toBeCloseTo(1500, 2);
    expect(summary.agePensionFromYear).toBe(2047);
  });

  it("taxes earnings before inflation, not only the growth above it", () => {
    const [row] = projectFire(
      household([{ birthDate: "1980-01-01", superBalance: 103000 }], {
        inflationRate: 0.03,
        growthRateAccumulation: 0.08,
        growthRateBridge: 0.08,
      }),
      2026,
    ).years;
    // 8% of 103,000 is 8,240 in year-end dollars, 8,000 in today's; growth
    // above inflation is 5,000 of that.
    expect(row.superGrowthBeforeTax).toBeCloseTo(5000, 2);
    expect(row.superEarningsTax).toBeCloseTo(1200, 2);
  });

  it("allows for the tax when testing whether super will be enough", () => {
    const people = [
      { birthDate: "1968-01-01", superBalance: 100000, nonSuperBalance: 0 },
    ];
    const [row] = projectFire(household(people), 2026).years;
    // Two years to 60 at 10% less 15% of it: 100,000 x 1.085^2.
    expect(row.superAtPreservation).toBeCloseTo(117722.5, 2);
  });
});

describe("minimum withdrawals from super", () => {
  const retiree = (birthDate: string, rest: Partial<FireInputs> = {}) =>
    projectFire(
      household([{ birthDate, superBalance: 1000000 }], {
        growthRateRetirement: 0,
        growthRateBridge: 0,
        ...rest,
      }),
      2026,
    ).years[0];

  it.each([
    ["1966-01-01", 40000],
    ["1961-01-01", 50000],
    ["1951-01-01", 60000],
    ["1946-01-01", 70000],
    ["1941-01-01", 90000],
    ["1936-01-01", 110000],
    ["1931-01-01", 140000],
  ])("pays someone born %s at least %d", (birthDate, minimum) => {
    const row = retiree(birthDate);
    expect(row.superMinimumWithdrawal).toBe(minimum);
    expect(row.superWithdrawals).toBe(minimum);
    // Nothing to spend it on: it is invested outside super.
    expect(row.nonSuperEnd).toBe(minimum);
    expect(row.superEnd).toBe(1000000 - minimum);
  });

  it("pays the bills before anything else is drawn", () => {
    const people = [
      {
        birthDate: "1966-01-01",
        superBalance: 1000000,
        nonSuperBalance: 100000,
      },
    ];
    const [row] = projectFire(
      household(people, {
        annualExpenses: 60000,
        growthRateRetirement: 0,
        superMustLastToAge: 70,
      }),
      2026,
    ).years;
    expect(row.superWithdrawals).toBe(40000);
    expect(row.nonSuperInvested).toBe(-20000);
  });

  it("counts towards a larger withdrawal rather than adding to it", () => {
    expect(
      retiree("1966-01-01", {
        annualExpenses: 45000,
        superMustLastToAge: 70,
      }),
    ).toMatchObject({
      superWithdrawals: 45000,
      superMinimumWithdrawal: 40000,
      nonSuperEnd: 0,
    });
  });

  it("leaves super alone until its owner is in pension phase", () => {
    // 59: retired with money outside super, but super is still locked.
    expect(retiree("1967-01-01").superMinimumWithdrawal).toBe(0);
    // 61 and still working: spending needs the salary.
    const [working] = projectFire(
      household(
        [{ birthDate: "1965-01-01", superBalance: 100000, salary: 90000 }],
        { annualExpenses: 60000 },
      ),
      2026,
    ).years;
    expect(working.phase).toBe("WORKING");
    expect(working.superWithdrawals).toBe(0);
  });

  it("never takes super its owner has chosen not to reach yet", () => {
    const { years } = projectFire(
      household(
        [
          {
            birthDate: "1960-01-01",
            preservationAgeOverride: 70,
            superBalance: 1000000,
            nonSuperBalance: 500000,
          },
        ],
        {
          annualExpenses: 40000,
          growthRateBridge: 0,
          growthRateRetirement: 0,
          superMustLastToAge: 80,
        },
      ),
      2026,
    );
    expect(years[0].phase).toBe("BRIDGING");
    expect(years.slice(0, 4).map((r) => r.superWithdrawals)).toEqual([
      0, 0, 0, 0,
    ]);
    expect(years[4].superMinimumWithdrawal).toBe(50000);
  });

  it("applies to pension phase only, not what the cap keeps out", () => {
    expect(
      retiree("1966-01-01", { transferBalanceCap: 600000 }).superWithdrawals,
    ).toBe(24000);
  });

  it("uses the owner's own rates, and the current ones for an older scenario", () => {
    expect(
      retiree("1966-01-01", {
        superMinimumWithdrawals: [{ fromAge: 0, rate: 0.02 }],
      }).superWithdrawals,
    ).toBe(20000);
    expect(
      retiree("1966-01-01", { superMinimumWithdrawals: undefined })
        .superWithdrawals,
    ).toBe(40000);
  });
});

describe("super reached at each person's own age", () => {
  const couple = (nonSuper: number, older: number, younger: number) =>
    household(
      [
        {
          birthDate: "1966-01-01",
          superBalance: older,
          nonSuperBalance: nonSuper,
        },
        { birthDate: "1976-01-01", superBalance: younger },
      ],
      {
        annualExpenses: 50000,
        growthRateAccumulation: 0,
        growthRateBridge: 0,
        growthRateRetirement: 0,
        superMustLastToAge: 80,
        withdrawalGainShare: 0,
      },
    );

  it("will not retire a couple on super only the younger holds", () => {
    // 1,000,000 covers all 20 years, but it cannot be reached until 2036.
    const { summary, years } = projectFire(couple(0, 0, 1000000), 2026);
    expect(summary.superAccessYears).toEqual([2026, 2036]);
    expect(years[0].bridgeRequired).toBeCloseTo(500000, 2);
    expect(years[0].bridgeOk).toBe(false);
    expect(summary.fireYear).toBe(2036);
    expect(
      years.filter((r) => r.year < 2036).every((r) => r.superWithdrawals === 0),
    ).toBe(true);
  });

  it("retires them when the older person's super covers the wait", () => {
    const { summary, years } = projectFire(
      couple(100000, 400000, 500000),
      2026,
    );
    expect(years[0].bridgeRequired).toBeCloseTo(100000, 2);
    expect(summary.fireYear).toBe(2026);
    expect(summary.fundsRunOutYear).toBe(2046);
    const second = years.map((r) => r.people[1].superWithdrawals);
    expect(second.slice(0, 10).every((v) => v === 0)).toBe(true);
    expect(second[10]).toBe(50000);
  });

  it("reaches super through whoever gets there first", () => {
    const { summary } = projectFire(
      household([
        { birthDate: "1970-01-01", preservationAgeOverride: 70 },
        { birthDate: "1975-01-01" },
      ]),
      2026,
    );
    expect(summary.preservationYear).toBe(2035);
    expect(summary.preservationAge).toBe(60);
  });
});

describe("capital gains from 1 July 2027", () => {
  const seller = (rest: Partial<FireInputs> = {}) =>
    household([{ birthDate: "1980-01-01", nonSuperBalance: 4000000 }], {
      annualExpenses: 200000,
      growthRateAccumulation: 0,
      growthRateBridge: 0,
      growthRateRetirement: 0,
      superMustLastToAge: 60,
      medicareLevyRate: 0,
      withdrawalGainShare: 0.5,
      ...rest,
    });

  it("halves the gain on a withdrawal before the changeover", () => {
    const [row] = projectFire(seller(), 2026).years;
    // 200,000 sold, half of it gain, half of that taxable.
    expect(row.investmentIncomeTaxable).toBeCloseTo(50000, 2);
  });

  it("keeps the discount on earlier gains when nothing has grown since", () => {
    const { years } = projectFire(seller(), 2026);
    const later = years.find((r) => r.year === 2030)!;
    expect(later.investmentIncomeTaxable).toBeCloseTo(50000, 0);
  });

  it("taxes real growth since the changeover in full", () => {
    const [row] = projectFire(
      seller({ withdrawalGainShare: 0, growthRateBridge: 0.1 }),
      2026,
    ).years;
    expect(row.investmentIncomeTaxable).toBe(0);
    const reform = projectFire(
      seller({ withdrawalGainShare: 0, growthRateBridge: 0.1 }),
      2026,
    ).years.find((r) => r.year === 2029)!;
    const always = projectFire(
      seller({
        withdrawalGainShare: 0,
        growthRateBridge: 0.1,
        capitalGains: { ...defaultCapitalGains(), indexationFrom2027: false },
      }),
      2026,
    ).years.find((r) => r.year === 2029)!;
    expect(reform.investmentIncomeTaxable).toBeGreaterThan(0);
    // Without indexation the share stays where the owner set it: none.
    expect(always.investmentIncomeTaxable).toBe(0);
  });

  it("taxes realised gains in the return in full once indexed, half in 2027's first half", () => {
    const inputs = household(
      [{ birthDate: "1990-01-01", nonSuperBalance: 100000 }],
      {
        withdrawalGainShare: 0,
        returnMix: {
          ...ALL_UNREALISED,
          discountedGains: 1,
          unrealisedGains: 0,
        },
        capitalGains: { indexationFrom2027: true, minimumTaxRate: 0 },
      },
    );
    const { years } = projectFire(inputs, 2026);
    const share = (i: number) =>
      years[i].investmentIncomeTaxable / years[i].investmentGrowth;
    expect(share(0)).toBeCloseTo(0.5, 6);
    expect(share(1)).toBeCloseTo(0.75, 6);
    expect(share(2)).toBeCloseTo(1, 6);
  });

  it("charges the minimum tax on a low income's indexed gain", () => {
    const inputs = household(
      [{ birthDate: "1990-01-01", nonSuperBalance: 100000 }],
      {
        withdrawalGainShare: 0,
        returnMix: {
          ...ALL_UNREALISED,
          discountedGains: 1,
          unrealisedGains: 0,
        },
      },
    );
    const row = projectFire(inputs, 2026).years[2];
    // About 11,900 of gain, under the tax-free threshold: 30% all the same.
    expect(row.investmentTax).toBeCloseTo(row.investmentGrowth * 0.3, 2);
  });

  it("spares someone paid the Age Pension from the minimum tax", () => {
    const inputs = household(
      [{ birthDate: "1950-01-01", nonSuperBalance: 100000 }],
      {
        withdrawalGainShare: 0,
        returnMix: {
          ...ALL_UNREALISED,
          discountedGains: 1,
          unrealisedGains: 0,
        },
        agePension: defaultAgePension(),
      },
    );
    const row = projectFire(inputs, 2028).years[0];
    expect(row.agePension).toBeGreaterThan(0);
    expect(row.investmentTax).toBe(0);
  });
});

describe("the Age Pension in the projection", () => {
  const pensioner = (applies: boolean) =>
    household(
      [
        {
          birthDate: "1962-01-01",
          preservationAgeOverride: 60,
          superBalance: 200000,
        },
      ],
      {
        annualExpenses: 40000,
        growthRateAccumulation: 0,
        growthRateBridge: 0,
        growthRateRetirement: 0,
        superMustLastToAge: 90,
        agePension: { ...defaultAgePension(), applies },
      },
    );

  it("is paid from the qualifying age and not before", () => {
    const { summary, years } = projectFire(pensioner(true), 2026);
    expect(years.find((r) => r.year === 2028)!.agePension).toBe(0);
    expect(summary.agePensionFromYear).toBe(2029);
    expect(projectFire(pensioner(false), 2026).summary.agePensionFromYear).toBe(
      null,
    );
  });

  it("counts the pension towards the years it is paid", () => {
    const inputs = pensioner(true);
    const enough = {
      ...inputs,
      people: [{ ...inputs.people[0], superBalance: 310000 }],
    };
    const { summary, years } = projectFire(enough, 2026);
    // Needs 120,000 to 67 and 7,819.80 a year for the 23 after: 299,855.40.
    expect(years[0].superRequired).toBeCloseTo(299855.4, 1);
    expect(summary.fireYear).toBe(2026);
    // Without it the same household needs 1,120,000 and never gets there.
    const without = { ...enough, agePension: NO_PENSION };
    expect(projectFire(without, 2026).summary.fireYear).toBeNull();
    // 190,000 is left by 2029, and 5% of it must come out: more than the
    // 7,819.80 needed, so the rest is invested outside super.
    const first = years.find((r) => r.year === 2029)!;
    expect(first.superWithdrawals).toBeCloseTo(9500, 2);
    expect(first.nonSuperInvested).toBeCloseTo(1680.2, 2);
    expect(years.filter((r) => r.year < 2052).every((r) => !r.shortfall)).toBe(
      true,
    );
  });

  it("asks for the same super whatever the household is on track to hold", () => {
    const required = [0, 310000, 1000000, 3000000].map((superBalance) => {
      const inputs = pensioner(true);
      return projectFire(
        { ...inputs, people: [{ ...inputs.people[0], superBalance }] },
        2026,
      ).years[0].superRequired;
    });
    // A larger balance is paid less pension, but that is no reason to need it.
    for (const figure of required) expect(figure).toBeCloseTo(299855.4, 1);
  });

  it("counts the pension the sum needed would itself bring", () => {
    const inputs = pensioner(true);
    const [row] = projectFire(
      {
        ...inputs,
        superMustLastToAge: 68,
        people: [
          {
            ...inputs.people[0],
            birthDate: "1959-01-01",
            superBalance: 900000,
          },
        ],
        agePension: { ...defaultAgePension(), otherAssets: 633000 },
      },
      2026,
    ).years;
    // One year of 40,000. Holding B leaves a pension of 32,180.20 less 7.8
    // cents on each dollar over the free area, 300,000 + B:
    // B + 8,780.20 - 0.078 B = 40,000, so B = 31,219.80 / 0.922.
    expect(row.superRequired).toBeCloseTo(33860.95, 2);
  });

  it("does not let the pension's surplus pay for the years before it", () => {
    // Seven years at 40,000 before 67 need 280,000; the couple's pension then
    // pays 8,516 more than they spend, which arrives too late to help.
    const couple = household(
      [
        { birthDate: "1966-01-01", superBalance: 90000 },
        { birthDate: "1966-01-01", superBalance: 90000 },
      ],
      {
        annualExpenses: 40000,
        growthRateAccumulation: 0,
        growthRateBridge: 0,
        growthRateRetirement: 0,
        agePension: defaultAgePension(),
      },
    );
    const { summary, years } = projectFire(couple, 2026);
    expect(years[0].superRequired).toBeCloseTo(280000, 2);
    expect(summary.fireYear).not.toBe(2026);
  });

  it("does not tax the pension", () => {
    const { years } = projectFire(pensioner(true), 2030);
    // 200,000 deemed at 6,164: 288 over the free area, half of it lost.
    expect(years[0].agePension).toBeCloseTo(32180.2 - 144, 2);
    expect(years[0].incomeTax).toBe(0);
  });
});

describe("tax one person's savings cannot cover", () => {
  it("comes out of the other's savings before it is a shortfall", () => {
    const { years } = projectFire(
      household(
        [
          { birthDate: "1967-01-01", nonSuperBalance: 100000 },
          { birthDate: "1967-01-01", nonSuperBalance: 95000 },
        ],
        {
          annualExpenses: 100000,
          growthRateAccumulation: 0,
          growthRateBridge: 0,
          growthRateRetirement: 0,
          withdrawalGainShare: 1,
          medicareLevyRate: 0,
          capitalGains: { indexationFrom2027: false, minimumTaxRate: 0 },
        },
      ),
      2026,
    );
    // 50,000 taxable: 26,800 x 15% + 5,000 x 30% = 5,520, with the first
    // person's savings all spent.
    expect(years[0].investmentTax).toBeCloseTo(5520, 2);
    expect(years[0].shortfall).toBe(0);
    expect(years[0].people.map((p) => p.nonSuperEnd)).toEqual([0, 89480]);
  });
});
