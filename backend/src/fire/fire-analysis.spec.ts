import { analyseFire, INFLATION_SHOCK, SEARCH_LIMIT } from "./fire-analysis";
import { defaultFireInputs } from "./fire-defaults";
import {
  MARKET_HISTORY,
  MARKET_HISTORY_START,
  realShareReturns,
} from "./fire-market-history";
import { projectFire } from "./fire-projection";
import { FireInputs, FirePersonInputs } from "./fire-types";

/**
 * A person of 56 in 2026 with no growth, inflation, tax or pension, so every
 * answer is a sum anyone can do: 50,000 a year from 2026 to 2049 (super must
 * last to 80) is 1,200,000, and super waits until 2030.
 */
function plain(
  person: Partial<FirePersonInputs> = {},
  rest: Partial<FireInputs> = {},
): FireInputs {
  const base = defaultFireInputs();
  return {
    ...base,
    people: [
      {
        ...base.people[0],
        birthDate: "1970-01-01",
        nonSuperBalance: 400_000,
        superBalance: 800_000,
        employerSuperRate: 0,
        ...person,
      },
    ],
    annualExpenses: 50_000,
    inflationRate: 0,
    growthRateAccumulation: 0,
    growthRateBridge: 0,
    growthRateRetirement: 0,
    superMustLastToAge: 80,
    taxBrackets: [{ threshold: 0, rate: 0 }],
    medicareLevyRate: 0,
    withdrawalGainShare: 0,
    agePension: { ...base.agePension!, applies: false },
    ...rest,
  };
}

const OPTIONS = { crashFall: 0.3, shareOfShares: 0.7, volatility: 0.12 };
const analyse = (inputs: FireInputs, year = 2026, options = OPTIONS) =>
  analyseFire(inputs, 2026, year, options);
const fireYear = (inputs: FireInputs) =>
  projectFire(inputs, 2026).summary.fireYear;

describe("life stages", () => {
  it("counts part-time pay after FIRE towards what must be held", () => {
    const short = { nonSuperBalance: 340_000 };
    expect(fireYear(plain(short))).toBeNull();
    const inputs = plain(
      { ...short, partTimeSalary: 30_000 },
      { partTimeYears: 2 },
    );
    const { summary, years } = projectFire(inputs, 2026);
    expect(summary.fireYear).toBe(2026);
    expect(summary.fundsRunOutYear).toBe(2050);
    expect(years.slice(0, 3).map((r) => r.salary)).toEqual([30_000, 30_000, 0]);
  });

  it("does not start part-time work again in the rows after FIRE", () => {
    const { years } = projectFire(
      plain({ partTimeSalary: 30_000 }, { partTimeYears: 2 }),
      2026,
    );
    // 2027 has one part-time year left and two years at the full 50,000.
    expect(years[1].bridgeRequired).toBe(120_000);
    expect(years[2].bridgeRequired).toBe(100_000);
  });

  it("pays the employer's super on part-time pay but no voluntary super", () => {
    const [row] = projectFire(
      plain(
        {
          partTimeSalary: 30_000,
          employerSuperRate: 0.12,
          salarySacrificeRate: 0.1,
          nonConcessionalRate: 0.1,
        },
        { partTimeYears: 2 },
      ),
      2026,
    ).years;
    expect(row.phase).toBe("BRIDGING");
    expect(row.concessionalContributions).toBe(3600);
    expect(row.nonConcessionalContributions).toBe(0);
  });

  it("adds a one-off amount in its year, for later years only", () => {
    const oneOff = (year: number, amount: number) => ({
      oneOffAmounts: [{ label: "Inheritance", year, amount }],
    });
    // 100,000 pays for two years of the bridge; 200,000 arrives in the fourth.
    const late = plain(
      { nonSuperBalance: 100_000, superBalance: 2_000_000 },
      oneOff(2029, 200_000),
    );
    expect(projectFire(late, 2026).years[0].bridgeOk).toBe(false);
    // What the bridge does not use is still there once super opens.
    const early = plain({ nonSuperBalance: 100_000 }, oneOff(2027, 300_000));
    const { summary, years } = projectFire(early, 2026);
    expect(summary.fireYear).toBe(2026);
    expect(summary.fundsRunOutYear).toBe(2050);
    expect(years[1].oneOffAmount).toBe(300_000);
    expect(years[1].incomeTax).toBe(0);
  });
});

describe("analyseFire", () => {
  it("applies the shock for three years, to the part held in shares", () => {
    // No tax and no expected growth: a year is the balance less 50,000, plus
    // the shock's return on the balance less half that spending.
    const inputs = plain(
      { birthDate: "1960-01-01", nonSuperBalance: 2_000_000, superBalance: 0 },
      {
        returnMix: {
          frankedDividends: 0,
          unfrankedIncome: 0,
          discountedGains: 0,
          undiscountedGains: 0,
          unrealisedGains: 1,
        },
        capitalGains: {
          ...defaultFireInputs().capitalGains!,
          indexationFrom2027: false,
        },
        firstPersonInvestmentShare: 1,
      },
    );
    const { inflationShock, endYear } = analyse(inputs, 2026, {
      ...OPTIONS,
      shareOfShares: 0.5,
    });
    let balance = 2_000_000;
    for (let i = 0; i < endYear - 2026; i++) {
      const [shares, inflation] = INFLATION_SHOCK[i] ?? [0, 0];
      const real = (1 + shares / 100) / (1 + inflation / 100) - 1;
      balance += -50_000 + (balance - 25_000) * real * 0.5;
    }
    expect(inflationShock.endBalance).toBeCloseTo(balance, 0);
  });

  it("repeats the inflation shock from the retirement year", () => {
    // Expected growth well above the shock's three years, so it ends behind.
    const inputs = plain(
      { birthDate: "1960-01-01", nonSuperBalance: 2_000_000, superBalance: 0 },
      { growthRateBridge: 0.08, growthRateRetirement: 0.08 },
    );
    const at = (shareOfShares: number) =>
      analyse(inputs, 2026, { ...OPTIONS, shareOfShares });
    // No growth expected and nothing in shares: the shock changes nothing.
    const none = { ...OPTIONS, shareOfShares: 0 };
    const flat = analyse(plain(), 2026, none);
    expect(flat.inflationShock).toEqual(flat.expected);
    const real = INFLATION_SHOCK.map(
      ([shares, inflation]) => (1 + shares / 100) / (1 + inflation / 100),
    );
    // Shares are lower at the end of 2022 and back above the start in 2024.
    expect(real[0]).toBeCloseTo(0.762, 3);
    expect(real[0] * real[1]).toBeLessThan(1);
    expect(real[0] * real[1] * real[2]).toBeGreaterThan(1);
    const shocked = at(1);
    expect(shocked.inflationShock.endBalance).toBeLessThan(
      shocked.expected.endBalance,
    );
  });

  it("finds the figures a plan that exactly lasts needs", () => {
    const a = analyse(plain());
    // 50,000 planned over 1,200,000 held.
    expect(a.targets.plannedRate).toEqual({
      rate: 50_000 / 1_200_000,
      spending: 50_000,
    });
    expect(a.endYear).toBe(2050);
    expect(a.expected).toEqual({
      ranOutYear: null,
      ranOutAge: null,
      endBalance: 0,
    });
    expect(a.targets).toMatchObject({
      extraSavingsAYear: null,
      extraToday: 0,
      mostSpending: 50_000,
      fireNumber: 1_200_000,
      expectedThen: 1_200_000,
      heldNow: 1_200_000,
      coast: { year: 2026, balance: 1_200_000 },
    });
  });

  it("finds what a later year would take", () => {
    // 19 years from 2031 cost 950,000; 900,000 is held and pay is all spent.
    const { targets } = analyse(
      plain({ nonSuperBalance: 100_000, salary: 50_000 }),
      2031,
    );
    expect(targets.extraSavingsAYear).toBe(10_000);
    expect(targets.extraToday).toBe(50_000);
    expect(targets.fireNumber).toBe(950_000);
    expect(targets.mostSpending).toBe(47_368);
    expect(targets.coast).toBeNull();
  });

  it("finds when saving could stop", () => {
    // 930,000 held, 10,000 saved a year: 950,000 at the start of 2028.
    const { targets } = analyse(
      plain({ nonSuperBalance: 130_000, salary: 60_000 }),
      2031,
    );
    expect(targets.coast).toEqual({ year: 2028, balance: 950_000 });
  });

  it("says there is no amount when none up to the limit works", () => {
    const { targets } = analyse(
      plain({}, { annualExpenses: SEARCH_LIMIT * 2 }),
    );
    expect(targets.extraToday).toBeNull();
    expect(targets.fireNumber).toBeNull();
    expect(targets.mostSpending).toBe(50_000);
  });

  it("hurts most when the crash comes first", () => {
    const { crashes } = analyse(plain());
    expect(crashes.map((c) => c.crashYear)).toEqual([2026, 2031, 2036]);
    const ages = crashes.map((c) => c.ranOutAge!);
    expect(ages[0]).toBeLessThan(ages[1]);
    expect(ages[1]).toBeLessThan(ages[2]);
    // Outside super 350,000 less 30% of the 375,000 average is 237,500; super
    // 800,000 less 30%, 15% of that loss coming back as tax, is 596,000. The
    // 833,500 pays for sixteen years from 2027.
    expect(crashes[0].ranOutYear).toBe(2043);
  });

  it("replays every past start with enough years after it", () => {
    const none = analyse(plain(), 2026, { ...OPTIONS, shareOfShares: 0 });
    expect(none.history.sequences).toHaveLength(MARKET_HISTORY.length - 23);
    // Nothing in shares only keeps pace with inflation, so each ends alike.
    expect(none.history.sequences.every((s) => s.ranOutYear === null)).toBe(
      true,
    );
    expect(none.history.sequences[0].marketYear).toBe(1950);
  });

  it("works out the plan's own withdrawal rate", () => {
    // Nothing grows: 1,200,000 over 24 years is 50,000 a year, or 1/24.
    const level = { rate: 50_000 / 1_200_000, spending: 50_000 };
    const flat = analyse(plain(), 2026, { ...OPTIONS, shareOfShares: 0 });
    expect(flat.targets.withdrawalRate).toEqual(level);
    expect(flat.targets.pastMarketsRate).toEqual(level);
    // What is held decides it, not what is spent now.
    const thrifty = plain({}, { annualExpenses: 20_000 });
    expect(analyse(thrifty).targets.withdrawalRate).toEqual(level);
    expect(projectFire(thrifty, 2026).summary.withdrawalRate).toEqual(level);
  });

  it("answers it for the FIRE year on the projection", () => {
    const inputs = plain({ nonSuperBalance: 130_000, salary: 60_000 });
    const { summary } = projectFire(inputs, 2026);
    expect(summary.withdrawalRate).toEqual(
      analyse(inputs, summary.fireYear!).targets.withdrawalRate,
    );
    const never = plain({ nonSuperBalance: 0, superBalance: 0 });
    expect(projectFire(never, 2026).summary.withdrawalRate).toBeNull();
  });

  it("finds the most that every past run of markets could pay for", () => {
    const { rate, spending } = analyse(plain()).targets.pastMarketsRate!;
    expect(rate).toBe(spending! / 1_200_000);
    const failures = (annualExpenses: number) =>
      analyse(plain({}, { annualExpenses })).history.sequences.filter(
        (s) => s.ranOutYear !== null,
      ).length;
    expect(failures(spending!)).toBe(0);
    expect(failures(spending! + 1)).toBeGreaterThan(0);
  });

  it("ties each chance of lasting to the most that could be spent", () => {
    const { ratesByChance, runs } = analyse(plain()).random;
    expect(ratesByChance.map((r) => r.chance)).toEqual([
      0.99, 0.95, 0.9, 0.8, 0.5,
    ]);
    const lasted = (annualExpenses: number) =>
      analyse(plain({}, { annualExpenses })).random.lasted;
    const { chance, rate, spending } = ratesByChance[1];
    expect(rate).toBe(spending! / 1_200_000);
    expect(lasted(spending!)).toBeGreaterThanOrEqual(chance * runs);
    expect(lasted(spending! + 1)).toBeLessThan(chance * runs);
    const spendings = ratesByChance.map((r) => r.spending!);
    expect(spendings).toEqual([...spendings].sort((a, b) => a - b));
  });

  it("judges the runs until super can be reached on those years alone", () => {
    // 56 in 2026 with super from 2030: four years, paid from outside super.
    const { untilPreservation, lasted } = analyse(plain()).random;
    expect(untilPreservation!.year).toBe(2030);
    expect(untilPreservation!.lasted).toBeGreaterThanOrEqual(lasted);
    // With nothing random, 400,000 outside super is 100,000 a year for four.
    const calm = analyse(plain(), 2026, { ...OPTIONS, volatility: 0 }).random;
    expect(
      calm.untilPreservation!.ratesByChance.map((r) => r.spending),
    ).toEqual([100_000, 100_000, 100_000, 100_000, 100_000]);
    // Super already open when work stops: nothing to judge.
    const open = analyse(plain({ birthDate: "1960-01-01" })).random;
    expect(open.untilPreservation).toBeNull();
    // Running short in the very year super opens still lasted until then.
    const edge = analyse(
      plain({ superBalance: 0 }, { annualExpenses: 100_000 }),
      2026,
      { ...OPTIONS, volatility: 0 },
    ).random;
    expect(edge.lasted).toBe(0);
    expect(edge.untilPreservation!.lasted).toBe(edge.runs);
    // A couple is judged up to the first of the two to reach super.
    const [older] = plain().people;
    const couple = analyse(
      plain({}, { people: [older, { ...older, birthDate: "1975-01-01" }] }),
    ).random;
    expect(couple.untilPreservation!.year).toBe(2030);
  });

  it("has no rate with nothing held, or no past run long enough", () => {
    const nothing = analyse(plain({ nonSuperBalance: 0, superBalance: 0 }));
    expect(nothing.targets.withdrawalRate.rate).toBeNull();
    expect(nothing.targets.pastMarketsRate!.rate).toBeNull();
    const long = analyse(
      plain({ birthDate: "2000-01-01" }, { superMustLastToAge: 110 }),
    );
    expect(long.history.sequences).toEqual([]);
    expect(long.targets.pastMarketsRate).toBeNull();
    expect(long.targets.withdrawalRate.rate).not.toBeNull();
  });

  it("gives the expected path when nothing is random, and repeats itself", () => {
    const calm = analyse(plain(), 2026, { ...OPTIONS, volatility: 0 }).random;
    expect(calm.lasted).toBe(calm.runs);
    expect(calm.bands[1]).toEqual({
      year: 2027,
      low: 1_150_000,
      middle: 1_150_000,
      high: 1_150_000,
    });
    expect(calm.bands).toHaveLength(25);
    // With nothing random every chance is the expected rate.
    expect(calm.ratesByChance.map((r) => r.spending)).toEqual([
      50_000, 50_000, 50_000, 50_000, 50_000,
    ]);
    const wild = analyse(plain()).random;
    expect(wild).toEqual(analyse(plain()).random);
    expect(wild.lasted).toBeGreaterThan(0);
    expect(wild.lasted).toBeLessThan(wild.runs);
    expect(wild.medianRanOutAge).toBeGreaterThan(56);
  });

  it("counts super that falls while being drawn to nothing as short", () => {
    // 60, no outside savings, 100,000 drawn from 100,000 of super: the fall
    // takes 30% of the 50,000 average, less 15% tax back.
    const a = analyse(
      plain(
        { birthDate: "1966-01-01", nonSuperBalance: 0, superBalance: 100_000 },
        { annualExpenses: 100_000, superMustLastToAge: 61 },
      ),
    );
    expect(a.expected.ranOutYear).toBeNull();
    expect(a.crashes[0].ranOutYear).toBe(2026);
  });

  it("tests to the horizon once past the age super must last to", () => {
    expect(analyse(plain(), 2055).endYear).toBe(2071);
  });
});

describe("market history", () => {
  it("covers 1950 to 2024 and takes inflation off", () => {
    expect(MARKET_HISTORY_START + MARKET_HISTORY.length - 1).toBe(2024);
    // 2008: -40.4% with 3.67% inflation.
    expect(realShareReturns()[58]).toBeCloseTo(0.596 / 1.0367 - 1, 10);
  });
});

describe("a crash deeper than a minimum withdrawal can survive", () => {
  it("counts what was withdrawn and invested before calling it short", () => {
    const inputs = plain(
      {
        birthDate: "1931-01-01",
        nonSuperBalance: 0,
        superBalance: 1_000_000,
      },
      { annualExpenses: 10_000, superMustLastToAge: 96 },
    );
    const [crash] = analyse(inputs, 2026, {
      ...OPTIONS,
      crashFall: 0.93,
    }).crashes;
    // 140,000 must come out of super that ends 4,900 overdrawn. 130,000 of it
    // was invested and is worth 69,550, which covers that.
    expect(crash.ranOutYear).toBeNull();
    expect(crash.endBalance).toBeCloseTo(64_650, 2);
  });
});
