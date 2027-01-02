import { sumMoney } from "../common/round.util";
import { agePensionFor } from "./fire-age-pension";
import { withRuleDefaults } from "./fire-defaults";
import { FireAdjustment, FireInputs } from "./fire-types";
import {
  annualRepayment,
  birthYear,
  incomeTax,
  nominalInTodaysDollars,
  oldestIndex,
  preservationAgeOf,
  realRate,
} from "./fire-tax";
import { copyState, FireState, yearFlows, YearFlows } from "./fire-year-flows";

/** The projection runs until the oldest person turns this age. */
export const FIRE_HORIZON_AGE = 100;

/** A shortfall below this (a hundredth of a cent) is rounding, not a gap. */
export const SHORTFALL_EPSILON = 0.0001;

/** What a what-if run changes in a year (docs/specs/fire-projection.md, section 10). */
export interface YearOverrides {
  /** The year's real return, in place of the phase's own. */
  growth?: number;
  /** After-tax savings added on top of the year's surplus. */
  extraSavings?: number;
  /** Household spending before dated changes, in place of `annualExpenses`. */
  annualExpenses?: number;
  /** Spend any surplus and make no voluntary super contribution. */
  stopSaving?: boolean;
}

export type FireModel = ReturnType<typeof createFireModel>;

/**
 * One scenario's calendar and yearly figures, in today's dollars, and the
 * step that runs a year of it. The projection and every what-if run share it,
 * so they cannot disagree about what a year costs or earns.
 * `retireYear` is the year full-time work stops; null while it has not.
 */
export function createFireModel(given: FireInputs, startYear: number) {
  const inputs = withRuleDefaults(given);
  const people = inputs.people;
  const oldest = people[oldestIndex(people)];
  const oldestBirthYear = birthYear(oldest);
  const accessYears = people.map((p) => birthYear(p) + preservationAgeOf(p));
  const preservationYear = Math.min(...accessYears);
  const firstToReach = accessYears.indexOf(preservationYear);
  const preservationAge = preservationAgeOf(people[firstToReach]);
  const allSuperYear = Math.max(...accessYears);
  const superEndYear = oldestBirthYear + inputs.superMustLastToAge;
  const horizonEndYear = Math.max(
    startYear,
    oldestBirthYear + FIRE_HORIZON_AGE,
  );

  const rAcc = realRate(inputs.growthRateAccumulation, inputs.inflationRate);
  const rBridge = realRate(inputs.growthRateBridge, inputs.inflationRate);
  const rRet = realRate(inputs.growthRateRetirement, inputs.inflationRate);

  const { paid: mortgage, idle } = mortgageRepayments(
    inputs,
    startYear,
    Math.max(horizonEndYear, superEndYear),
  );
  const mortgageFor = (year: number): number => mortgage.get(year) ?? 0;

  const adjustmentApplies = (a: FireAdjustment, year: number): boolean =>
    year >= a.fromYear && (a.toYear === null || year <= a.toYear);

  const adjustmentFor = (
    kind: string,
    year: number,
    person: number | null,
  ): number =>
    inputs.adjustments
      .filter(
        (a) =>
          a.kind === kind &&
          (person === null || a.person === person) &&
          adjustmentApplies(a, year),
      )
      .reduce((sum, a) => sum + a.amount, 0);

  const expensesFor = (
    year: number,
    base: number = inputs.annualExpenses,
  ): number => Math.max(0, base + adjustmentFor("EXPENSE", year, null));
  const oneOffFor = (year: number): number =>
    sum(
      (inputs.oneOffAmounts ?? [])
        .filter((o) => o.year === year)
        .map((o) => o.amount),
    );
  const fullSalaryFor = (person: number, year: number): number =>
    Math.max(0, people[person].salary + adjustmentFor("SALARY", year, person));
  /** Part-time pay for the first years after `retireYear`; null: still working. */
  const salaryFor = (
    person: number,
    year: number,
    retireYear: number | null,
  ): number => {
    if (retireYear === null || year < retireYear) {
      return fullSalaryFor(person, year);
    }
    return year < retireYear + (inputs.partTimeYears ?? 0)
      ? Math.max(0, people[person].partTimeSalary ?? 0)
      : 0;
  };
  const otherIncomeFor = (person: number, year: number): number =>
    people[person].otherIncome + adjustmentFor("OTHER_INCOME", year, person);

  /**
   * What a year costs once retired at `retireYear`, after the income that
   * continues or is earned part time, net of its tax, and any one-off amount.
   */
  const needFor = (year: number, retireYear: number): number =>
    expensesFor(year) +
    mortgageFor(year) -
    oneOffFor(year) -
    people.reduce((total, _p, i) => {
      const income = otherIncomeFor(i, year) + salaryFor(i, year, retireYear);
      return (
        total +
        income -
        incomeTax(income, inputs.taxBrackets, inputs.medicareLevyRate)
      );
    }, 0);

  /**
   * The household's Age Pension in `year` as a function of the assets the
   * tests count; its other income is worked out once, not at every sum tried.
   */
  const pensionOn = (
    year: number,
    retireYear: number,
  ): ((assessed: number) => number) => {
    const ages = people.map((p) => year - birthYear(p));
    const salaries = people.map((_p, i) => salaryFor(i, year, retireYear));
    const otherIncomes = people.map((_p, i) => otherIncomeFor(i, year));
    return (assessed) =>
      sum(
        agePensionFor(inputs.agePension, {
          ages,
          nonSuper: assessed,
          assessedSuper: 0,
          salaries,
          otherIncomes,
        }),
      );
  };

  const growthFor = (year: number, hasRetired: boolean): number =>
    !hasRetired ? rAcc : year < preservationYear ? rBridge : rRet;

  /** Runs one year on `state`, in place. */
  const step = (
    state: FireState,
    year: number,
    retireYear: number | null,
    overrides: YearOverrides = {},
  ): YearFlows => {
    const hasRetired = retireYear !== null && year >= retireYear;
    return yearFlows({
      inputs,
      year,
      isFirstYear: year === startYear,
      retired: hasRetired,
      superAccessible: accessYears.map((y) => year >= y),
      growth: overrides.growth ?? growthFor(year, hasRetired),
      balances: state,
      salaryFor: (person, y) => salaryFor(person, y, retireYear),
      otherIncomeFor,
      expenses: expensesFor(year, overrides.annualExpenses),
      mortgage: mortgageFor(year),
      idleCash: idle.get(year) ?? [],
      oneOff: oneOffFor(year) + (overrides.extraSavings ?? 0),
      stopSaving: overrides.stopSaving ?? false,
    });
  };

  /**
   * What a dollar of a person's super at the start of `year` is worth when
   * super is first reached. It grows at the household's rate less the tax on
   * its earnings; years after the first person's access are brought back at
   * the rate the needs of those years are discounted at.
   */
  const superGrowthToAccess = (person: number, year: number): number => {
    let value = 1;
    for (let y = year; y < accessYears[person]; y++) {
      const growth = growthFor(y, true);
      const tax =
        inputs.superAccumulationTaxRate *
        nominalInTodaysDollars(growth, inputs.inflationRate);
      value *= 1 + growth - tax;
      if (y >= preservationYear) value /= 1 + growth;
    }
    return value;
  };

  /**
   * The year the money no longer has to reach, for a household retiring in
   * `retireYear`: when the oldest person turns `superMustLastToAge`, or past
   * that age the end of the projection.
   */
  const endYearFor = (retireYear: number): number =>
    retireYear < superEndYear ? superEndYear : horizonEndYear + 1;

  /**
   * The first year that goes short for a household holding `state` as `from`
   * opens and retired since `retireYear`, run year by year to `endYearFor`
   * with its taxes, pension and withdrawals; null when none does.
   */
  const shortYearFrom = (
    state: FireState,
    from: number,
    retireYear: number,
  ): number | null => {
    const s = copyState(state);
    for (let year = from; year < endYearFor(from); year++) {
      if (step(s, year, retireYear).shortfall > SHORTFALL_EPSILON) return year;
    }
    return null;
  };

  return {
    inputs,
    startYear,
    oldestBirthYear,
    accessYears,
    preservationYear,
    preservationAge,
    allSuperYear,
    superEndYear,
    horizonEndYear,
    rates: { accumulation: rAcc, bridge: rBridge, retirement: rRet },
    adjustmentApplies,
    expensesFor,
    mortgageFor,
    oneOffFor,
    needFor,
    pensionOn,
    step,
    endYearFor,
    shortYearFrom,
    superGrowthToAccess,
  };
}

/**
 * The real (today's dollars) mortgage repayment for each year: a fixed nominal
 * repayment amortising the balance over the years remaining plus any extra,
 * deflated by inflation, ending the year the balance is cleared. `idle` is, per
 * person, the money held outside super that offsets a loan as each year opens
 * and so earns nothing.
 */
function mortgageRepayments(
  inputs: FireInputs,
  startYear: number,
  endYear: number,
): { paid: Map<number, number>; idle: Map<number, number[]> } {
  const out = new Map<number, number>();
  const idle = new Map<number, number[]>();
  const deflatorFor = (year: number): number =>
    Math.pow(1 + inputs.inflationRate, year - startYear);
  const pay = (year: number, nominal: number): void => {
    out.set(year, (out.get(year) ?? 0) + nominal / deflatorFor(year));
  };

  const m = inputs.mortgage;
  if (m && m.balance > 0) {
    const payment =
      annualRepayment(m.balance, m.interestRate, m.yearsRemaining) +
      m.extraAnnualRepayment;
    let balance = m.balance;
    for (let year = startYear; year <= endYear && balance > 0; year++) {
      const owing = balance * (1 + m.interestRate);
      const paid = Math.min(payment, owing);
      balance = owing - paid;
      pay(year, paid);
      if (balance < SHORTFALL_EPSILON) balance = 0;
    }
  }

  // A Monize loan makes its own instalments, with interest charged between
  // them on what its offset accounts do not cover.
  for (const loan of inputs.homeLoans ?? []) {
    const periodicRate = loan.interestRate / loan.periodsPerYear;
    let balance = loan.balance;
    const inPlan = loan.offsetInPlan ?? [];
    const held = sum(inPlan);
    for (let year = startYear; year <= endYear && balance > 0; year++) {
      // No more of the money is tied up than is offsetting what is owed.
      // The plan's money keeps its value in today's dollars, so only the loan
      // it is compared with is deflated.
      const covered = Math.min(
        held,
        loan.offsetBalance,
        balance / deflatorFor(year),
      );
      if (covered > 0) {
        const before = idle.get(year) ?? [];
        idle.set(
          year,
          inPlan.map((mine, i) => (before[i] ?? 0) + (covered * mine) / held),
        );
      }
      let paidInYear = 0;
      for (let n = 0; n < loan.periodsPerYear && balance > 0; n++) {
        const owing =
          balance + Math.max(0, balance - loan.offsetBalance) * periodicRate;
        const paid = Math.min(loan.repayment, owing);
        balance = owing - paid;
        paidInYear += paid;
        if (balance < SHORTFALL_EPSILON) balance = 0;
      }
      pay(year, paidInYear);
    }
  }
  return { paid: out, idle };
}

function sum(values: number[]): number {
  return sumMoney(values);
}
