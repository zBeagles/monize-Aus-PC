import { projectFire } from "./fire-projection";
import { defaultAgePension, defaultFireInputs } from "./fire-defaults";
import { incomeTax } from "./fire-tax";
import { FireInputs } from "./fire-types";

/**
 * The rules the source spreadsheet worked under: untaxed super earnings, the
 * 50% discount on every gain, no Age Pension and no minimum withdrawals.
 */
const SPREADSHEET_RULES: Partial<FireInputs> = {
  superAccumulationTaxRate: 0,
  capitalGains: { indexationFrom2027: false, minimumTaxRate: 0 },
  agePension: { ...defaultAgePension(), applies: false },
  superMinimumWithdrawals: [],
};

/**
 * The worked example from the source spreadsheet's "Option 1" (a single
 * person born 1978, projection starting 2024), with the spreadsheet's 2024
 * brackets. The spreadsheet reaches FIRE in 2033, aged 55.
 */
function spreadsheetExample(): FireInputs {
  const base = defaultFireInputs();
  return {
    ...base,
    ...SPREADSHEET_RULES,
    people: [
      {
        ...base.people[0],
        name: "Example",
        birthDate: "1978-07-01",
        nonSuperBalance: 40000,
        superBalance: 70000,
        salary: 180000,
        employerSuperRate: 0.12,
        salarySacrificeRate: 0.15,
      },
    ],
    annualExpenses: 80000,
    inflationRate: 0.04,
    growthRateAccumulation: 0.08,
    growthRateBridge: 0.05,
    growthRateRetirement: 0.035,
    superMustLastToAge: 80,
    adjustments: [
      {
        label: "Pension",
        kind: "OTHER_INCOME",
        person: 0,
        fromYear: 2033,
        toYear: null,
        amount: 35000,
      },
      {
        label: "Pension rise",
        kind: "OTHER_INCOME",
        person: 0,
        fromYear: 2045,
        toYear: null,
        amount: 5000,
      },
      {
        label: "Spend less at 70",
        kind: "EXPENSE",
        person: 0,
        fromYear: 2048,
        toYear: null,
        amount: -10000,
      },
    ],
    taxBrackets: [
      { threshold: 0, rate: 0 },
      { threshold: 18200, rate: 0.16 },
      { threshold: 45000, rate: 0.3 },
      { threshold: 135000, rate: 0.37 },
      { threshold: 190000, rate: 0.45 },
    ],
    concessionalCap: 30000,
    returnMix: {
      frankedDividends: 0,
      unfrankedIncome: 0,
      discountedGains: 0.04,
      undiscountedGains: 0,
      unrealisedGains: 0.96,
    },
  };
}

function single(
  overrides: Partial<FireInputs["people"][number]>,
  rest: Partial<FireInputs> = {},
): FireInputs {
  const base = defaultFireInputs();
  return {
    ...base,
    people: [
      { ...base.people[0], name: "A", birthDate: "1980-01-01", ...overrides },
    ],
    ...rest,
  };
}

describe("projectFire", () => {
  it("matches the source spreadsheet's worked example", () => {
    const { summary, years } = projectFire(spreadsheetExample(), 2024);
    expect(summary.preservationAge).toBe(60);
    expect(summary.preservationYear).toBe(2038);
    // The spreadsheet says 2033; it pays the FIRE year's super contributions
    // after testing on that year's opening balances (spec section 6). Its
    // sums also pass 2034, which run year by year is 21,981 short in 2057,
    // before the age super must last to, so FIRE is 2035.
    const early = years.find((r) => r.year === 2034)!;
    // Super at preservation if retiring at the start of 2034: the spreadsheet's
    // own figure for that year, to the dollar.
    expect(Math.round(early.superAtPreservation)).toBe(427994);
    expect(early.bridgeOk).toBe(true);
    expect(early.combinedOk).toBe(true);
    expect(early.lastsOk).toBe(false);
    expect(summary.fireYear).toBe(2035);
    expect(summary.yearsToFire).toBe(11);
    expect(summary.ageAtFire).toBe(57);
    expect(summary.additionalSuperHelps).toBe(true);
    const fire = years.find((r) => r.year === 2035)!;
    expect(fire.lastsOk).toBe(true);
    expect(fire.superOk).toBe(false);
    expect(fire.phase).toBe("BRIDGING");
    expect(years.find((r) => r.year === 2038)!.phase).toBe("SUPER_ACCESSIBLE");
    expect(summary.nonSuperAtPreservation).toBeCloseTo(
      years.find((r) => r.year === 2038)!.nonSuperStart,
      4,
    );
    // Worked outside the engine: the money now outlasts age 80.
    expect(summary.fundsRunOutYear).toBe(2061);
    expect(Math.round(years.find((r) => r.year === 2057)!.superEnd)).toBe(
      130289,
    );
    expect(summary.horizonEndYear).toBe(2078);
    expect(summary.realRates.accumulation).toBeCloseTo(0.0384615, 6);
  });

  it("stops salary and contributions from the FIRE year", () => {
    const { summary, years } = projectFire(spreadsheetExample(), 2024);
    const before = years.find((r) => r.year === summary.fireYear! - 1)!;
    const fire = years.find((r) => r.year === summary.fireYear)!;
    expect(before.salary).toBe(180000);
    expect(before.superContributions).toBeGreaterThan(0);
    expect(fire.salary).toBe(0);
    expect(fire.superContributions).toBe(0);
  });

  it("never reaches FIRE when spending outruns income, and says so with nulls", () => {
    const { summary, years } = projectFire(
      single({ salary: 50000 }, { annualExpenses: 90000 }),
      2026,
    );
    expect(summary.fireYear).toBeNull();
    expect(summary.yearsToFire).toBeNull();
    expect(summary.ageAtFire).toBeNull();
    expect(summary.additionalSuperHelps).toBeNull();
    expect(summary.fundsRunOutYear).toBeNull();
    expect(years.every((r) => r.phase === "WORKING")).toBe(true);
    // A working year that spends more than it earns is a shortfall, never a
    // draw on preserved super.
    expect(years[0].shortfall).toBeGreaterThan(0);
    expect(years[0].superWithdrawals).toBe(0);
  });

  it("is already FIRE when the balances already cover everything", () => {
    const { summary } = projectFire(
      single(
        { nonSuperBalance: 5_000_000, superBalance: 5_000_000, salary: 100000 },
        { annualExpenses: 50000 },
      ),
      2026,
    );
    expect(summary.fireYear).toBe(2026);
    expect(summary.yearsToFire).toBe(0);
    expect(summary.ageAtFire).toBe(46);
    expect(summary.fundsRunOutYear).toBeNull();
    expect(summary.additionalSuperHelps).toBe(false);
  });

  it("does not touch super before preservation age, and records the gap", () => {
    // Retired by test (FIRE now) but the bridge money is short once the
    // spending jumps; super must not be drawn before 2040.
    const inputs = single(
      { nonSuperBalance: 400000, superBalance: 2_000_000 },
      {
        annualExpenses: 40000,
        adjustments: [
          {
            label: "Jump",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2027,
            toYear: 2039,
            amount: 200000,
          },
        ],
        growthRateBridge: 0.03,
        inflationRate: 0.03,
      },
    );
    const { summary, years } = projectFire(inputs, 2026);
    expect(summary.preservationYear).toBe(2040);
    const bridging = years.filter((r) => r.year < 2040);
    expect(bridging.every((r) => r.superWithdrawals === 0)).toBe(true);
    expect(bridging.some((r) => r.shortfall > 0)).toBe(true);
  });

  it("draws super once it can be reached and dates the year funds run out", () => {
    const inputs = single(
      {
        birthDate: "1960-01-01",
        preservationAgeOverride: null,
        nonSuperBalance: 50000,
        superBalance: 400000,
      },
      { annualExpenses: 60000, superMustLastToAge: 70, inflationRate: 0.03 },
    );
    const { summary, years } = projectFire(inputs, 2026);
    expect(summary.preservationAge).toBe(55);
    expect(summary.fireYear).toBe(2026);
    expect(years[1].superWithdrawals).toBeGreaterThan(0);
    expect(summary.fundsRunOutYear).not.toBeNull();
    expect(summary.fundsRunOutAge).toBe(summary.fundsRunOutYear! - 1960);
    const runOut = years.find((r) => r.year === summary.fundsRunOutYear)!;
    expect(runOut.shortfall).toBeGreaterThan(0);
    expect(summary.nonSuperAtPreservation).toBeNull();
  });

  it("caps employer plus salary-sacrifice contributions at the concessional cap", () => {
    const { years } = projectFire(
      single(
        { salary: 300000, employerSuperRate: 0.12, salarySacrificeRate: 0.2 },
        {
          annualExpenses: 1_000_000,
          concessionalCap: 30000,
          contributionsTaxRate: 0.15,
        },
      ),
      2026,
    );
    expect(years[0].superContributions).toBeCloseTo(30000 * 0.85, 4);
    expect(years[0].concessionalContributions).toBeCloseTo(30000, 4);
    expect(years[0].contributionsTax).toBeCloseTo(4500, 4);
    expect(years[0].nonConcessionalContributions).toBe(0);
  });

  it("taxes concessional contributions on deposit but not non-concessional ones", () => {
    const { years } = projectFire(
      single(
        {
          salary: 100000,
          employerSuperRate: 0.12,
          salarySacrificeRate: 0.05,
          nonConcessionalRate: 0.1,
        },
        { annualExpenses: 1_000_000, contributionsTaxRate: 0.15 },
      ),
      2026,
    );
    const [first] = years;
    // 12,000 super guarantee + 5,000 salary sacrifice, 15% taxed on deposit.
    expect(first.concessionalContributions).toBeCloseTo(17000, 4);
    expect(first.contributionsTax).toBeCloseTo(2550, 4);
    // 10,000 from after-tax pay goes in whole.
    expect(first.nonConcessionalContributions).toBeCloseTo(10000, 4);
    expect(first.superContributions).toBeCloseTo(17000 - 2550 + 10000, 4);
    expect(first.people[0].contributionsTax).toBeCloseTo(2550, 4);
  });

  it("applies an adjustment from its first year to its last, inclusive", () => {
    const inputs = single(
      { salary: 0 },
      {
        annualExpenses: 10000,
        adjustments: [
          {
            label: "Car",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2027,
            toYear: 2028,
            amount: 30000,
          },
          {
            label: "Less",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2030,
            toYear: null,
            amount: -20000,
          },
        ],
      },
    );
    const { years } = projectFire(inputs, 2026);
    expect(years.slice(0, 5).map((r) => r.expenses)).toEqual([
      10000, 40000, 40000, 10000, 0,
    ]);
  });

  it("reports each dated change's amount only in the years it applies", () => {
    const inputs = single(
      { salary: 0 },
      {
        annualExpenses: 10000,
        adjustments: [
          {
            label: "Car",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2027,
            toYear: 2028,
            amount: 30000,
          },
          {
            label: "Less",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2029,
            toYear: null,
            amount: -2000,
          },
        ],
      },
    );
    const { years } = projectFire(inputs, 2026);
    expect(years.slice(0, 5).map((r) => r.adjustmentAmounts)).toEqual([
      [null, null],
      [30000, null],
      [30000, null],
      [null, -2000],
      [null, -2000],
    ]);
  });

  it("reports how far the changes actually moved salary, income and spending", () => {
    const inputs = single(
      { salary: 100000, otherIncome: 5000, salarySacrificeRate: 0.1 },
      {
        // Spending this low would retire on the Age Pension straight away.
        ...SPREADSHEET_RULES,
        annualExpenses: 10000,
        adjustments: [
          {
            label: "Raise",
            kind: "SALARY",
            person: 0,
            fromYear: 2027,
            toYear: null,
            amount: 20000,
          },
          {
            label: "Rent",
            kind: "OTHER_INCOME",
            person: 0,
            fromYear: 2027,
            toYear: 2027,
            amount: 8000,
          },
          {
            label: "Car",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2027,
            toYear: 2027,
            amount: 30000,
          },
          {
            label: "Downsize",
            kind: "EXPENSE",
            person: 0,
            fromYear: 2028,
            toYear: 2028,
            amount: -15000,
          },
        ],
      },
    );
    const { years } = projectFire(inputs, 2026);
    const [y2026, y2027, y2028] = years;
    expect(y2026.salaryChanges).toBe(0);
    expect(y2026.expenseChanges).toBe(0);
    expect(y2026.salarySacrifice).toBe(10000);
    expect(y2027.salary - y2027.salaryChanges).toBe(100000);
    expect(y2027.salaryChanges).toBe(20000);
    expect(y2027.otherIncomeChanges).toBe(8000);
    expect(y2027.expenseChanges).toBe(30000);
    expect(y2027.salarySacrifice).toBe(12000);
    // A cut cannot take spending below zero, so it moves spending only by
    // what there was to cut.
    expect(y2028.expenses).toBe(0);
    expect(y2028.expenseChanges).toBe(-10000);
    // Once retired, a salary change no longer counts.
    const retired = years.find((r) => r.phase !== "WORKING");
    expect(retired).toBeDefined();
    expect(retired!.salary).toBe(0);
    expect(retired!.salaryChanges).toBe(0);
  });

  it("reports the investment growth and super growth that move the balances", () => {
    const inputs = spreadsheetExample();
    const { years } = projectFire(inputs, 2024);
    const first = years[0];
    expect(first.investmentGrowth).toBeGreaterThan(0);
    expect(first.superGrowth).toBeGreaterThan(0);
    // Super closes on its opening balance plus net contributions plus growth.
    expect(first.superEnd).toBeCloseTo(
      first.superStart +
        first.superContributions -
        first.superWithdrawals +
        first.superGrowth,
      2,
    );
    // Income tax is on salary and other income alone; the return adds its own.
    expect(first.incomeTax).toBeGreaterThan(0);
    expect(first.investmentTax).toBeGreaterThan(0);
    expect(first.investmentTax).toBeLessThan(first.investmentGrowth);
  });

  it("taxes investment income through the person's own brackets, not all at the top rate", () => {
    // No salary, no spending: the year's only income is a 30,000 unfranked
    // return, which straddles the tax-free threshold.
    const inputs = single(
      { salary: 0, otherIncome: 0, nonSuperBalance: 500000, superBalance: 0 },
      {
        annualExpenses: 0,
        inflationRate: 0,
        growthRateAccumulation: 0.06,
        growthRateBridge: 0.06,
        growthRateRetirement: 0.06,
        returnMix: {
          frankedDividends: 0,
          unfrankedIncome: 1,
          discountedGains: 0,
          undiscountedGains: 0,
          unrealisedGains: 0,
        },
      },
    );
    const [first] = projectFire(inputs, 2026).years;
    expect(first.investmentGrowth).toBeCloseTo(30000, 2);
    expect(first.investmentIncomeTaxable).toBeCloseTo(30000, 2);
    // (30,000 - 18,200) x 15% + 2% levy on 30,000 = 2,370. Taxing it all at
    // the 17% marginal rate would give 5,100.
    expect(first.investmentTax).toBeCloseTo(2370, 2);
    expect(first.people[0].investmentTax).toBeCloseTo(2370, 2);
  });

  it("credits franking against the investment tax and refunds any excess", () => {
    const inputs = single(
      { salary: 0, otherIncome: 0, nonSuperBalance: 100000, superBalance: 0 },
      {
        annualExpenses: 0,
        inflationRate: 0,
        growthRateAccumulation: 0.07,
        growthRateBridge: 0.07,
        growthRateRetirement: 0.07,
        frankingCreditRate: 0.3,
        returnMix: {
          frankedDividends: 1,
          unfrankedIncome: 0,
          discountedGains: 0,
          undiscountedGains: 0,
          unrealisedGains: 0,
        },
      },
    );
    const [first] = projectFire(inputs, 2026).years;
    // 7,000 of dividends gross up to 10,000, below the tax-free threshold:
    // the whole 3,000 credit comes back.
    expect(first.investmentIncomeTaxable).toBeCloseTo(10000, 2);
    expect(first.investmentTax).toBeCloseTo(-3000, 2);
  });

  it("works a second person's investment tax on their own income, not the household's", () => {
    const base = defaultFireInputs();
    const inputs: FireInputs = {
      ...base,
      inflationRate: 0,
      people: [
        {
          ...base.people[0],
          name: "A",
          salary: 200000,
          nonSuperBalance: 100000,
        },
        {
          ...base.people[0],
          name: "B",
          salary: 0,
          otherIncome: 0,
          nonSuperBalance: 100000,
          superBalance: 0,
        },
      ],
    };
    const [first] = projectFire(inputs, 2026).years;
    const [a, b] = first.people;
    const credits = (p: typeof a) =>
      p.investmentGrowth * base.returnMix.frankedDividends * (0.3 / 0.7);
    // Each person's tax with their own investment income, less without it,
    // less their own franking credits.
    expect(b.investmentTax).toBeCloseTo(
      incomeTax(
        b.investmentIncomeTaxable,
        base.taxBrackets,
        base.medicareLevyRate,
      ) - credits(b),
      2,
    );
    const aTaxable = a.salary - a.salarySacrifice;
    expect(a.investmentTax).toBeCloseTo(
      incomeTax(
        aTaxable + a.investmentIncomeTaxable,
        base.taxBrackets,
        base.medicareLevyRate,
      ) -
        incomeTax(aTaxable, base.taxBrackets, base.medicareLevyRate) -
        credits(a),
      2,
    );
  });

  it("splits super growth into growth before tax, the earnings tax and growth after it", () => {
    const inputs = {
      ...spreadsheetExample(),
      superAccumulationTaxRate: 0.15,
      superEarningsTaxRate: 0.15,
    };
    const { years } = projectFire(inputs, 2024);
    // Tax falls on earnings before 4% inflation comes off: 8% while working
    // and 5% in the bridge, in today's dollars.
    const taxedEarnings = (row: (typeof years)[number]) => {
      const nominal = row.phase === "WORKING" ? 0.08 : 0.05;
      const real = (1 + nominal) / 1.04 - 1;
      return (row.superGrowthBeforeTax / real) * (nominal / 1.04);
    };
    for (const row of [years[0], years[12]]) {
      expect(row.superGrowthBeforeTax).toBeGreaterThan(0);
      expect(row.superEarningsTax).toBeGreaterThan(0);
      expect(row.superEarningsTax).toBeCloseTo(taxedEarnings(row) * 0.15, 2);
      expect(row.superGrowth).toBeCloseTo(
        row.superGrowthBeforeTax - row.superEarningsTax,
        2,
      );
    }
  });

  it("adds the Medicare levy surcharge and Division 293 tax to a high earner's year", () => {
    const base = defaultFireInputs();
    const highEarner = single(
      { salary: 300000, employerSuperRate: 0.12, salarySacrificeRate: 0 },
      {
        annualExpenses: 80000,
        // Growth that is never realised adds no income, so the figures
        // below are the salary's alone.
        returnMix: {
          frankedDividends: 0,
          unfrankedIncome: 0,
          discountedGains: 0,
          undiscountedGains: 0,
          unrealisedGains: 1,
        },
        medicareLevySurcharge: {
          ...base.medicareLevySurcharge!,
          applies: true,
        },
      },
    );
    const [withBoth] = projectFire(highEarner, 2026).years;
    // Taxable income 300,000 passes the top tier: 1.5% on all of it.
    expect(withBoth.medicareLevySurcharge).toBeCloseTo(4500, 2);
    // Concessional 32,500 (capped); 300,000 + 32,500 passes 250,000 by more.
    expect(withBoth.division293Tax).toBeCloseTo(32500 * 0.15, 2);

    const covered = single(
      { salary: 300000, employerSuperRate: 0.12, salarySacrificeRate: 0 },
      { annualExpenses: 80000 },
    );
    const [withCover] = projectFire(
      { ...covered, division293: undefined },
      2026,
    ).years;
    expect(withCover.medicareLevySurcharge).toBe(0);
    expect(withCover.division293Tax).toBe(0);
    // The surcharge is its own figure, not inside the income tax.
    expect(withBoth.incomeTax).toBeCloseTo(withCover.incomeTax, 2);
    // Both come out of the year's savings.
    expect(withBoth.nonSuperEnd).toBeLessThan(withCover.nonSuperEnd);
  });

  it("counts the taxable investment return in the surcharge and Division 293 tests", () => {
    const base = defaultFireInputs();
    const investor = single(
      {
        salary: 100000,
        employerSuperRate: 0.12,
        salarySacrificeRate: 0,
        nonSuperBalance: 2000000,
      },
      {
        // Too much spending to retire yet, so the salary keeps coming.
        annualExpenses: 250000,
        // No capital gain on the year's withdrawals, to isolate the return.
        withdrawalGainShare: 0,
        returnMix: {
          frankedDividends: 0,
          unfrankedIncome: 1,
          discountedGains: 0,
          undiscountedGains: 0,
          unrealisedGains: 0,
        },
        medicareLevySurcharge: {
          ...base.medicareLevySurcharge!,
          applies: true,
        },
        division293: { threshold: 120000, rate: 0.15 },
      },
    );
    const [year] = projectFire(investor, 2026).years;
    // Salary alone (100,000) is under the first tier; the return takes the
    // income past the top tier, and the whole income is surcharged.
    const income = 100000 + year.investmentGrowth;
    expect(year.investmentGrowth).toBeGreaterThan(64000);
    expect(year.medicareLevySurcharge).toBeCloseTo(income * 0.015, 2);
    // Division 293 counts the return too: 12,000 of contributions, all over.
    expect(year.division293Tax).toBeCloseTo(12000 * 0.15, 2);
  });

  it("tests a couple's surcharge on their combined income", () => {
    const base = defaultFireInputs();
    const tiers = [
      { threshold: 0, rate: 0 },
      { threshold: 210000, rate: 0.01 },
    ];
    const couple: FireInputs = {
      ...base,
      people: [
        { ...base.people[0], birthDate: "1980-01-01", salary: 120000 },
        { ...base.people[0], birthDate: "1981-01-01", salary: 120000 },
      ],
      annualExpenses: 80000,
      returnMix: {
        frankedDividends: 0,
        unfrankedIncome: 0,
        discountedGains: 0,
        undiscountedGains: 0,
        unrealisedGains: 1,
      },
      medicareLevySurcharge: { applies: true, tiers },
    };
    const [year] = projectFire(couple, 2026).years;
    // Each earns under the family threshold; together they pass it.
    expect(year.medicareLevySurcharge).toBeCloseTo(2400, 2);
  });

  it("dates the year super must last until from the oldest person", () => {
    const { summary } = projectFire(spreadsheetExample(), 2024);
    expect(summary.superMustLastYear).toBe(1978 + 80);
  });

  it("deflates a fixed nominal mortgage repayment and stops when it is paid off", () => {
    const inputs = single(
      { salary: 200000 },
      {
        annualExpenses: 10000,
        inflationRate: 0.05,
        mortgage: {
          balance: 100000,
          interestRate: 0,
          yearsRemaining: 4,
          extraAnnualRepayment: 0,
        },
      },
    );
    const { years } = projectFire(inputs, 2026);
    expect(years[0].mortgageRepayment).toBe(25000);
    expect(years[1].mortgageRepayment).toBeCloseTo(25000 / 1.05, 4);
    expect(years[3].mortgageRepayment).toBeCloseTo(
      25000 / Math.pow(1.05, 3),
      4,
    );
    expect(years[4].mortgageRepayment).toBe(0);
  });

  it("splits a couple's surplus by the share and draws the larger balance first", () => {
    const base = defaultFireInputs();
    const inputs: FireInputs = {
      ...base,
      people: [
        {
          ...base.people[0],
          name: "A",
          birthDate: "1990-01-01",
          salary: 100000,
          nonSuperBalance: 0,
        },
        {
          ...base.people[0],
          name: "B",
          birthDate: "1992-01-01",
          salary: 0,
          nonSuperBalance: 0,
        },
      ],
      annualExpenses: 20000,
      firstPersonInvestmentShare: 0.25,
      growthRateAccumulation: 0.03,
      inflationRate: 0.03,
    };
    const { years } = projectFire(inputs, 2026);
    // Zero real growth: each end balance is exactly its share of the surplus.
    const surplus = years[0].nonSuperEnd;
    expect(surplus).toBeGreaterThan(0);
    expect(years[0].ages).toEqual([36, 34]);

    const drawing: FireInputs = {
      ...inputs,
      people: [
        { ...inputs.people[0], salary: 0, nonSuperBalance: 10000 },
        { ...inputs.people[1], nonSuperBalance: 50000 },
      ],
      withdrawalGainShare: 0,
    };
    const drawn = projectFire(drawing, 2026).years[0];
    expect(drawn.nonSuperEnd).toBeCloseTo(40000, 0);
  });

  it("puts each person's share of the surplus in their own investments", () => {
    const base = defaultFireInputs();
    const inputs: FireInputs = {
      ...base,
      people: [
        { ...base.people[0], name: "A", salary: 100000, nonSuperBalance: 0 },
        {
          ...base.people[0],
          name: "B",
          birthDate: "1992-01-01",
          salary: 60000,
          nonSuperBalance: 0,
        },
      ],
      annualExpenses: 40000,
      firstPersonInvestmentShare: 0.25,
    };
    const year = projectFire(inputs, 2026).years[0];
    const [a, b] = year.people;
    expect(year.nonSuperInvested).toBeGreaterThan(0);
    expect(a.nonSuperInvested).toBeCloseTo(year.nonSuperInvested * 0.25, 2);
    expect(b.nonSuperInvested).toBeCloseTo(year.nonSuperInvested * 0.75, 2);
  });

  it("reports per-person figures that add up to the household's", () => {
    const base = defaultFireInputs();
    const inputs: FireInputs = {
      ...base,
      people: [
        { ...base.people[0], name: "A", salary: 120000, superBalance: 80000 },
        {
          ...base.people[0],
          name: "B",
          birthDate: "1991-06-01",
          salary: 50000,
          superBalance: 20000,
          nonSuperBalance: 30000,
        },
      ],
    };
    const { years } = projectFire(inputs, 2026);
    const keys = [
      "salary",
      "otherIncome",
      "salarySacrifice",
      "incomeTax",
      "investmentTax",
      "investmentGrowth",
      "investmentIncomeTaxable",
      "superGrowthBeforeTax",
      "superEarningsTax",
      "superGrowth",
      "concessionalContributions",
      "contributionsTax",
      "nonConcessionalContributions",
      "superContributions",
      "superWithdrawals",
      "nonSuperInvested",
      "nonSuperStart",
      "nonSuperEnd",
      "superStart",
      "superEnd",
    ] as const;
    for (const row of [years[0], years[5], years[years.length - 1]]) {
      expect(row.people).toHaveLength(2);
      for (const key of keys) {
        expect(row.people[0][key] + row.people[1][key]).toBeCloseTo(
          row[key],
          1,
        );
      }
    }
  });
});
