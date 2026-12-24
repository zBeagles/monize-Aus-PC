import { roundMoney, sumMoney } from "../common/round.util";
import {
  FireInputs,
  FirePhase,
  FireProjection,
  FireYearRow,
} from "./fire-types";
import { birthYear } from "./fire-tax";
import { createFireModel, SHORTFALL_EPSILON } from "./fire-model";
import { smallestSumThatLasts } from "./fire-required";
import { expectedWithdrawalRate } from "./fire-analysis";
import { copyState, FireState, openingState } from "./fire-year-flows";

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
 * also bridges to the second one's. Those sums leave out some of what a year
 * does (tax on investments, spending through the year), so the years are then
 * run one by one, and FIRE is reached only if none of them goes short.
 * Once retired, salary and contributions
 * stop, spending is drawn from outside super first and from super once it can
 * be reached. The Age Pension comes off what those years need: for a sum
 * being tested, the pension a household holding that sum would be paid.
 */
export function projectFire(
  given: FireInputs,
  startYear: number,
): FireProjection {
  const model = createFireModel(given, startYear);
  const { inputs, accessYears, preservationYear, allSuperYear } = model;
  const { superEndYear, horizonEndYear, oldestBirthYear } = model;
  const { needFor, pensionOn, step, superGrowthToAccess, expensesFor } = model;
  const people = inputs.people;
  const { bridge: rBridge, retirement: rRet } = model.rates;

  /**
   * The smallest sum held at `from` that pays for years `from` to `to - 1`
   * once super can be reached. `exempt` is what of it the pension's tests do
   * not count in a year: super its owner is too young to draw on.
   */
  const requiredFrom = (
    from: number,
    to: number,
    retireYear: number,
    exempt: (year: number) => number = () => 0,
  ): number =>
    smallestSumThatLasts(
      Array.from({ length: Math.max(0, to - from) }, (_v, i) => {
        const year = from + i;
        const uncounted = exempt(year);
        const pension = pensionOn(year, retireYear);
        return {
          need: needFor(year, retireYear),
          pensionOn: (held: number) => pension(Math.max(0, held - uncounted)),
        };
      }),
      rRet,
    );

  /**
   * What must be held at `from` to pay for years `from` to `to - 1` of a
   * household retired at `retireYear`, less the Age Pension each would be
   * paid. `peak`, the highest running present value, is what must be held: a
   * later year's surplus cannot pay for an earlier one. `total` nets that
   * surplus off, so what is left at `to` can be read from it.
   */
  const presentValueOfNeeds = (
    from: number,
    to: number,
    rate: number,
    retireYear: number,
    pensions: ReadonlyMap<number, number>,
  ): { peak: number; total: number } => {
    let total = 0;
    let peak = 0;
    for (let year = from; year < to; year++) {
      total +=
        (needFor(year, retireYear) - (pensions.get(year) ?? 0)) /
        Math.pow(1 + rate, year - from + 1);
      peak = Math.max(peak, total);
    }
    return { peak, total };
  };

  /**
   * The Age Pension each year would be paid if the household retired at the
   * start of `from` with `state`. It depends on the balances left by then, so
   * it is read off a run of those years rather than guessed. Only the years
   * before super can be reached use it: nothing but what is held outside
   * super can pay for them, so there is no smaller sum to look for.
   */
  const pensionsIfRetired = (
    state: FireState,
    from: number,
    retireYear: number,
  ): ReadonlyMap<number, number> => {
    const paid = new Map<number, number>();
    if (!inputs.agePension.applies) return paid;
    const trial = copyState(state);
    for (let year = from; year < preservationYear; year++) {
      paid.set(year, step(trial, year, retireYear).agePension);
    }
    return paid;
  };

  /** Whether the Age Pension's tests leave a person's super out in `year`. */
  const superIsExempt = (person: number, year: number): boolean =>
    year < accessYears[person] &&
    year - birthYear(people[person]) < inputs.agePension.qualifyingAge;

  const balances = openingState(inputs);

  const rows: FireYearRow[] = [];
  let fireYear: number | null = null;
  let additionalSuperHelps: boolean | null = null;
  let fundsRunOutYear: number | null = null;
  let heldBackForSuper = false;

  for (let year = startYear; year <= horizonEndYear; year++) {
    const nonSuperStarts = [...balances.nonSuper];
    const superStarts = [...balances.super];
    const nonSuperStart = sum(nonSuperStarts);
    const superStart = sum(superStarts);

    // The retirement test, on the balances at the start of the year.
    // Once retired, its rows keep the year it happened: part-time work does
    // not start again.
    const since = fireYear ?? year;
    const pensions = pensionsIfRetired(balances, year, since);
    const beforePreservation = year < preservationYear;
    const accessFrom = Math.max(year, preservationYear);
    const growthToPreservation = beforePreservation
      ? Math.pow(1 + rBridge, preservationYear - year)
      : 1;
    const untilFirstSuper = beforePreservation
      ? presentValueOfNeeds(year, preservationYear, rBridge, since, pensions)
      : { peak: 0, total: 0 };
    // Past the age super must last to, the money must fund every year left
    // in the projection instead: a zero requirement would "retire" anyone.
    // Each person's super, worth at the year super is first reached.
    const superByPerson = superStarts.map(
      (b, i) => b * superGrowthToAccess(i, year),
    );
    const superRequired = requiredFrom(
      accessFrom,
      year < superEndYear ? superEndYear : horizonEndYear + 1,
      since,
      (y) =>
        sum(superByPerson.filter((_b, i) => superIsExempt(i, y))) *
        Math.pow(1 + rRet, y - accessFrom),
    );
    const superAtPreservation = sum(superByPerson);
    const firstSuper = sum(
      superByPerson.filter((_b, i) => accessYears[i] <= accessFrom),
    );
    // Between the first person's access and the last's, only the super
    // already reachable helps outside investments pay.
    const untilAllSuper = requiredFrom(accessFrom, allSuperYear, since);
    const bridgeRequired = Math.max(
      untilFirstSuper.peak,
      untilFirstSuper.total +
        Math.max(0, untilAllSuper - firstSuper) / growthToPreservation,
    );
    const leftoverAtPreservation =
      (nonSuperStart - untilFirstSuper.total) * growthToPreservation;
    const bridgeOk = nonSuperStart >= bridgeRequired;
    const superOk = superAtPreservation >= superRequired;
    const combinedOk =
      leftoverAtPreservation + superAtPreservation >= superRequired;

    const shortYear = model.shortYearFrom(balances, year, since);
    const lastsOk = shortYear === null;

    if (fireYear === null && bridgeOk && combinedOk && lastsOk) {
      fireYear = year;
      additionalSuperHelps = !superOk || heldBackForSuper;
    }
    // An earlier year the sums passed, which ran out only once everyone could
    // reach their super: more super would have carried it.
    if (
      fireYear === null &&
      bridgeOk &&
      combinedOk &&
      shortYear !== null &&
      shortYear >= allSuperYear
    ) {
      heldBackForSuper = true;
    }

    const retired = fireYear !== null;
    const phase: FirePhase = !retired
      ? "WORKING"
      : beforePreservation
        ? "BRIDGING"
        : "SUPER_ACCESSIBLE";
    const flows = step(balances, year, fireYear);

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
      mortgageRepayment: roundMoney(model.mortgageFor(year)),
      salary: roundMoney(flows.salary),
      otherIncome: roundMoney(flows.otherIncome),
      agePension: roundMoney(flows.agePension),
      agePensionAssets: roundMoney(flows.agePensionAssets),
      oneOffAmount: roundMoney(model.oneOffFor(year)),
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
        model.adjustmentApplies(a, year) ? roundMoney(a.amount) : null,
      ),
      concessionalContributions: roundMoney(flows.concessionalContributions),
      contributionsTax: roundMoney(flows.contributionsTax),
      nonConcessionalContributions: roundMoney(
        flows.nonConcessionalContributions,
      ),
      superContributions: roundMoney(flows.superContributions),
      superWithdrawals: roundMoney(flows.superWithdrawals),
      superMinimumWithdrawal: roundMoney(flows.superMinimumWithdrawal),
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
        superMinimumWithdrawal: roundMoney(p.superMinimumWithdrawal),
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
      lastsOk,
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
      preservationAge: model.preservationAge,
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
      withdrawalRate:
        fireYear === null ? null : expectedWithdrawalRate(model, fireYear),
      realRates: model.rates,
    },
    years: rows,
  };
}

function sum(values: number[]): number {
  return sumMoney(values);
}
