import { roundMoney, sumMoney } from "../common/round.util";
import { withRuleDefaults } from "./fire-defaults";
import {
  FireAdjustment,
  FireInputs,
  FirePhase,
  FireProjection,
  FireYearRow,
} from "./fire-types";
import {
  annualRepayment,
  birthYear,
  incomeTax,
  nominalInTodaysDollars,
  oldestIndex,
  preservationAgeOf,
  realRate,
} from "./fire-tax";
import {
  copyState,
  FireState,
  openingState,
  yearFlows,
  YearFlows,
} from "./fire-year-flows";

/** The projection runs until the oldest person turns this age. */
export const FIRE_HORIZON_AGE = 100;

/** A shortfall below this (a hundredth of a cent) is rounding, not a gap. */
export const SHORTFALL_EPSILON = 0.0001;

/**
 * Year-by-year FIRE projection (docs/specs/fire-projection.md). Everything is
 * in today's dollars: nominal growth rates are deflated by inflation with the
 * Fisher equation, so a figure in 2045 reads in 2026 purchasing power.
 *
 * At the start of each year that FIRE has not yet been reached, the household
 * retires if outside-super investments can fund every year until super can be
 * reached (the bridge) and what is left over, together with super grown to
 * then, can fund the years from then until `superMustLastToAge`. Each person's
 * super waits for their own preservation age, so a couple of different ages
 * also bridges to the second one's. Once retired, salary and contributions
 * stop, spending is drawn from outside super first and from super once it can
 * be reached. The Age Pension those years would be paid comes off what they
 * need.
 */
export function projectFire(
  given: FireInputs,
  startYear: number,
): FireProjection {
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

  const mortgage = mortgageRepayments(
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

  const expensesFor = (year: number): number =>
    Math.max(0, inputs.annualExpenses + adjustmentFor("EXPENSE", year, null));
  const salaryFor = (person: number, year: number): number =>
    Math.max(0, people[person].salary + adjustmentFor("SALARY", year, person));
  const otherIncomeFor = (person: number, year: number): number =>
    people[person].otherIncome + adjustmentFor("OTHER_INCOME", year, person);

  /** What a year costs after the income, net of its tax, that continues past FIRE. */
  const needFor = (year: number): number =>
    expensesFor(year) +
    mortgageFor(year) -
    people.reduce((total, _p, i) => {
      const other = otherIncomeFor(i, year);
      return (
        total +
        other -
        incomeTax(other, inputs.taxBrackets, inputs.medicareLevyRate)
      );
    }, 0);

  /**
   * What must be held at `from` to pay for years `from` to `to - 1`, less the
   * Age Pension each would be paid. It is the highest running present value,
   * not the last: a later year's surplus cannot pay for an earlier one.
   */
  const presentValueOfNeeds = (
    from: number,
    to: number,
    rate: number,
    pensions: ReadonlyMap<number, number>,
  ): number => {
    let total = 0;
    let peak = 0;
    for (let year = from; year < to; year++) {
      total +=
        (needFor(year) - (pensions.get(year) ?? 0)) /
        Math.pow(1 + rate, year - from + 1);
      peak = Math.max(peak, total);
    }
    return peak;
  };

  const growthFor = (year: number, hasRetired: boolean): number =>
    !hasRetired ? rAcc : year < preservationYear ? rBridge : rRet;

  /** Runs one year on `state`, in place. */
  const step = (
    state: FireState,
    year: number,
    hasRetired: boolean,
  ): YearFlows =>
    yearFlows({
      inputs,
      year,
      isFirstYear: year === startYear,
      retired: hasRetired,
      superAccessible: accessYears.map((y) => year >= y),
      growth: growthFor(year, hasRetired),
      balances: state,
      salaryFor,
      otherIncomeFor,
      expenses: expensesFor(year),
      mortgage: mortgageFor(year),
    });

  /**
   * The Age Pension each year would be paid if the household retired at the
   * start of `from` with `state`. It depends on the balances left by then, so
   * it is read off a run of those years rather than guessed.
   */
  const pensionsIfRetired = (
    state: FireState,
    from: number,
  ): ReadonlyMap<number, number> => {
    const paid = new Map<number, number>();
    if (!inputs.agePension.applies) return paid;
    const trial = copyState(state);
    for (
      let year = from;
      year < Math.max(superEndYear, horizonEndYear + 1);
      year++
    ) {
      paid.set(year, step(trial, year, true).agePension);
    }
    return paid;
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

  const balances = openingState(inputs);
  let retiredPensions: ReadonlyMap<number, number> | null = null;

  const rows: FireYearRow[] = [];
  let retired = false;
  let fireYear: number | null = null;
  let additionalSuperHelps: boolean | null = null;
  let fundsRunOutYear: number | null = null;

  for (let year = startYear; year <= horizonEndYear; year++) {
    const nonSuperStarts = [...balances.nonSuper];
    const superStarts = [...balances.super];
    const nonSuperStart = sum(nonSuperStarts);
    const superStart = sum(superStarts);

    // The retirement test, on the balances at the start of the year.
    const pensions = retiredPensions ?? pensionsIfRetired(balances, year);
    const beforePreservation = year < preservationYear;
    const accessFrom = Math.max(year, preservationYear);
    const growthToPreservation = beforePreservation
      ? Math.pow(1 + rBridge, preservationYear - year)
      : 1;
    const untilFirstSuper = beforePreservation
      ? presentValueOfNeeds(year, preservationYear, rBridge, pensions)
      : 0;
    // Past the age super must last to, the money must fund every year left
    // in the projection instead: a zero requirement would "retire" anyone.
    const superRequired = presentValueOfNeeds(
      accessFrom,
      year < superEndYear ? superEndYear : horizonEndYear + 1,
      rRet,
      pensions,
    );
    // Each person's super, worth at the year super is first reached.
    const superByPerson = superStarts.map(
      (b, i) => b * superGrowthToAccess(i, year),
    );
    const superAtPreservation = sum(superByPerson);
    const firstSuper = sum(
      superByPerson.filter((_b, i) => accessYears[i] <= accessFrom),
    );
    // Between the first person's access and the last's, only the super
    // already reachable helps outside investments pay.
    const untilAllSuper = presentValueOfNeeds(
      accessFrom,
      allSuperYear,
      rRet,
      pensions,
    );
    const bridgeRequired =
      untilFirstSuper +
      Math.max(0, untilAllSuper - firstSuper) / growthToPreservation;
    const leftoverAtPreservation =
      (nonSuperStart - untilFirstSuper) * growthToPreservation;
    const bridgeOk = nonSuperStart >= bridgeRequired;
    const superOk = superAtPreservation >= superRequired;
    const combinedOk =
      leftoverAtPreservation + superAtPreservation >= superRequired;

    if (!retired && bridgeOk && combinedOk) {
      retired = true;
      fireYear = year;
      additionalSuperHelps = !superOk;
      retiredPensions = pensions;
    }

    const phase: FirePhase = !retired
      ? "WORKING"
      : beforePreservation
        ? "BRIDGING"
        : "SUPER_ACCESSIBLE";
    const flows = step(balances, year, retired);

    if (
      retired &&
      fundsRunOutYear === null &&
      flows.shortfall > SHORTFALL_EPSILON
    ) {
      fundsRunOutYear = year;
    }

    rows.push({
      year,
      ages: people.map((p) => year - birthYear(p)),
      phase,
      expenses: roundMoney(expensesFor(year)),
      mortgageRepayment: roundMoney(mortgageFor(year)),
      salary: roundMoney(flows.salary),
      otherIncome: roundMoney(flows.otherIncome),
      agePension: roundMoney(flows.agePension),
      salaryChanges: roundMoney(flows.salaryChanges),
      otherIncomeChanges: roundMoney(flows.otherIncomeChanges),
      expenseChanges: roundMoney(
        expensesFor(year) - Math.max(0, inputs.annualExpenses),
      ),
      salarySacrifice: roundMoney(flows.salarySacrifice),
      incomeTax: roundMoney(flows.incomeTax),
      medicareLevySurcharge: roundMoney(flows.medicareLevySurcharge),
      division293Tax: roundMoney(flows.division293Tax),
      investmentTax: roundMoney(flows.investmentTax),
      investmentGrowth: roundMoney(flows.investmentGrowth),
      investmentIncomeTaxable: roundMoney(flows.investmentIncomeTaxable),
      superGrowthBeforeTax: roundMoney(flows.superGrowthBeforeTax),
      superEarningsTax: roundMoney(flows.superEarningsTax),
      superGrowth: roundMoney(flows.superGrowth),
      adjustmentAmounts: inputs.adjustments.map((a) =>
        adjustmentApplies(a, year) ? roundMoney(a.amount) : null,
      ),
      concessionalContributions: roundMoney(flows.concessionalContributions),
      contributionsTax: roundMoney(flows.contributionsTax),
      nonConcessionalContributions: roundMoney(
        flows.nonConcessionalContributions,
      ),
      superContributions: roundMoney(flows.superContributions),
      superWithdrawals: roundMoney(flows.superWithdrawals),
      nonSuperInvested: roundMoney(sum(flows.people.map((p) => p.invested))),
      nonSuperStart: roundMoney(nonSuperStart),
      nonSuperEnd: roundMoney(sum(balances.nonSuper)),
      superStart: roundMoney(superStart),
      superEnd: roundMoney(sum(balances.super)),
      people: flows.people.map((p, i) => ({
        salary: roundMoney(p.salary),
        otherIncome: roundMoney(p.otherIncome),
        agePension: roundMoney(p.agePension),
        salaryChanges: roundMoney(p.salaryChanges),
        otherIncomeChanges: roundMoney(p.otherIncomeChanges),
        salarySacrifice: roundMoney(p.salarySacrifice),
        incomeTax: roundMoney(p.incomeTax),
        medicareLevySurcharge: roundMoney(p.medicareLevySurcharge),
        division293Tax: roundMoney(p.division293Tax),
        investmentTax: roundMoney(p.investmentTax),
        investmentGrowth: roundMoney(p.investmentGrowth),
        investmentIncomeTaxable: roundMoney(p.investmentIncomeTaxable),
        superGrowthBeforeTax: roundMoney(p.superGrowthBeforeTax),
        superEarningsTax: roundMoney(p.superEarningsTax),
        superGrowth: roundMoney(p.superGrowth),
        concessionalContributions: roundMoney(p.concessionalContributions),
        contributionsTax: roundMoney(p.contributionsTax),
        nonConcessionalContributions: roundMoney(
          p.nonConcessionalContributions,
        ),
        superContributions: roundMoney(p.superContributions),
        superWithdrawals: roundMoney(p.superWithdrawals),
        nonSuperInvested: roundMoney(p.invested),
        nonSuperStart: roundMoney(nonSuperStarts[i]),
        nonSuperEnd: roundMoney(balances.nonSuper[i]),
        superStart: roundMoney(superStarts[i]),
        superEnd: roundMoney(balances.super[i]),
      })),
      bridgeRequired: roundMoney(bridgeRequired),
      superRequired: roundMoney(superRequired),
      superAtPreservation: roundMoney(superAtPreservation),
      bridgeOk,
      superOk,
      combinedOk,
      shortfall: roundMoney(flows.shortfall),
    });
  }

  const preservationRow = rows.find((r) => r.year === preservationYear);
  return {
    summary: {
      startYear,
      horizonEndYear,
      fireYear,
      yearsToFire: fireYear === null ? null : fireYear - startYear,
      ageAtFire: fireYear === null ? null : fireYear - oldestBirthYear,
      preservationAge,
      preservationYear,
      superAccessYears: accessYears,
      agePensionFromYear: rows.find((r) => r.agePension > 0)?.year ?? null,
      superMustLastYear: superEndYear,
      nonSuperAtPreservation: preservationRow
        ? preservationRow.nonSuperStart
        : null,
      fundsRunOutYear,
      fundsRunOutAge:
        fundsRunOutYear === null ? null : fundsRunOutYear - oldestBirthYear,
      additionalSuperHelps,
      realRates: { accumulation: rAcc, bridge: rBridge, retirement: rRet },
    },
    years: rows,
  };
}

/**
 * The real (today's dollars) mortgage repayment for each year: a fixed nominal
 * repayment amortising the balance over the years remaining plus any extra,
 * deflated by inflation, ending the year the balance is cleared.
 */
function mortgageRepayments(
  inputs: FireInputs,
  startYear: number,
  endYear: number,
): Map<number, number> {
  const out = new Map<number, number>();
  const m = inputs.mortgage;
  if (!m || m.balance <= 0) return out;
  const payment =
    annualRepayment(m.balance, m.interestRate, m.yearsRemaining) +
    m.extraAnnualRepayment;
  let balance = m.balance;
  for (let year = startYear; year <= endYear && balance > 0; year++) {
    const owing = balance * (1 + m.interestRate);
    const paid = Math.min(payment, owing);
    balance = owing - paid;
    const deflator = Math.pow(1 + inputs.inflationRate, year - startYear);
    out.set(year, paid / deflator);
    if (balance < SHORTFALL_EPSILON) balance = 0;
  }
  return out;
}

function sum(values: number[]): number {
  return sumMoney(values);
}
