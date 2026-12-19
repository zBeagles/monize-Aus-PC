import { roundMoney, sumMoney } from "../common/round.util";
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
  contributionsTax,
  division293Tax,
  frankingCreditShare,
  incomeTax,
  medicareSurchargeRate,
  oldestIndex,
  preservationAgeOf,
  taxableShare,
  realRate,
} from "./fire-tax";

/** The projection runs until the oldest person turns this age. */
export const FIRE_HORIZON_AGE = 100;

/** A shortfall below this (a hundredth of a cent) is rounding, not a gap. */
const SHORTFALL_EPSILON = 0.0001;

interface Balances {
  nonSuper: number[];
  super: number[];
}

/**
 * Year-by-year FIRE projection (docs/specs/fire-projection.md). Everything is
 * in today's dollars: nominal growth rates are deflated by inflation with the
 * Fisher equation, so a figure in 2045 reads in 2026 purchasing power.
 *
 * At the start of each year that FIRE has not yet been reached, the household
 * retires if outside-super investments can fund every year until the oldest
 * person's preservation age (the bridge) and what is left over, together with
 * super grown to that age, can fund the years from then until
 * `superMustLastToAge`. Once retired, salary and contributions stop, spending
 * is drawn from outside super first and from super once it can be reached.
 */
export function projectFire(
  inputs: FireInputs,
  startYear: number,
): FireProjection {
  const people = inputs.people;
  const oldest = people[oldestIndex(people)];
  const oldestBirthYear = birthYear(oldest);
  const preservationAge = preservationAgeOf(oldest);
  const preservationYear = oldestBirthYear + preservationAge;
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

  /** Present value at `from` of the needs of years `from` to `to - 1`. */
  const presentValueOfNeeds = (
    from: number,
    to: number,
    rate: number,
  ): number => {
    let total = 0;
    for (let year = from; year < to; year++) {
      total += needFor(year) / Math.pow(1 + rate, year - from + 1);
    }
    return Math.max(0, total);
  };

  const balances: Balances = {
    nonSuper: people.map((p) => p.nonSuperBalance),
    super: people.map((p) => p.superBalance),
  };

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
    const beforePreservation = year < preservationYear;
    const growthToPreservation = beforePreservation
      ? Math.pow(1 + rBridge, preservationYear - year)
      : 1;
    const bridgeRequired = beforePreservation
      ? presentValueOfNeeds(year, preservationYear, rBridge)
      : 0;
    // Past the age super must last to, the money must fund every year left
    // in the projection instead: a zero requirement would "retire" anyone.
    const superRequired = presentValueOfNeeds(
      Math.max(year, preservationYear),
      year < superEndYear ? superEndYear : horizonEndYear + 1,
      rRet,
    );
    const superAtPreservation = superStart * growthToPreservation;
    const leftoverAtPreservation =
      (nonSuperStart - bridgeRequired) * growthToPreservation;
    const bridgeOk = nonSuperStart >= bridgeRequired;
    const superOk = superAtPreservation >= superRequired;
    const combinedOk =
      leftoverAtPreservation + superAtPreservation >= superRequired;

    if (!retired && bridgeOk && combinedOk) {
      retired = true;
      fireYear = year;
      additionalSuperHelps = !superOk;
    }

    const phase: FirePhase = !retired
      ? "WORKING"
      : beforePreservation
        ? "BRIDGING"
        : "SUPER_ACCESSIBLE";
    const growth = !retired ? rAcc : beforePreservation ? rBridge : rRet;

    const flows = yearFlows({
      inputs,
      year,
      retired,
      superAccessible: !beforePreservation,
      growth,
      balances,
      salaryFor,
      otherIncomeFor,
      expenses: expensesFor(year),
      mortgage: mortgageFor(year),
    });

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

interface YearFlowArgs {
  inputs: FireInputs;
  year: number;
  retired: boolean;
  superAccessible: boolean;
  growth: number;
  balances: Balances;
  salaryFor: (person: number, year: number) => number;
  otherIncomeFor: (person: number, year: number) => number;
  expenses: number;
  mortgage: number;
}

/** One person's unrounded part of `YearFlows`. */
interface PersonFlows {
  salary: number;
  otherIncome: number;
  salaryChanges: number;
  otherIncomeChanges: number;
  salarySacrifice: number;
  incomeTax: number;
  medicareLevySurcharge: number;
  division293Tax: number;
  investmentTax: number;
  investmentGrowth: number;
  /**
   * The taxable part of the outside-super return paid out this year: franked
   * dividends grossed up, unfranked income, realised gains (discounted ones
   * halved) and half the gain realised by a withdrawal.
   */
  investmentIncomeTaxable: number;
  superGrowthBeforeTax: number;
  superEarningsTax: number;
  superGrowth: number;
  /** Employer (super guarantee) plus salary sacrifice, before contributions tax. */
  concessionalContributions: number;
  contributionsTax: number;
  /** After-tax contributions: no tax on the way in. */
  nonConcessionalContributions: number;
  superContributions: number;
  superWithdrawals: number;
  /** Net flow into investments outside super (negative: drawn). */
  invested: number;
}

interface YearFlows {
  people: PersonFlows[];
  salary: number;
  otherIncome: number;
  salaryChanges: number;
  otherIncomeChanges: number;
  salarySacrifice: number;
  incomeTax: number;
  medicareLevySurcharge: number;
  division293Tax: number;
  investmentTax: number;
  investmentGrowth: number;
  /**
   * The taxable part of the outside-super return paid out this year: franked
   * dividends grossed up, unfranked income, realised gains (discounted ones
   * halved) and half the gain realised by a withdrawal.
   */
  investmentIncomeTaxable: number;
  superGrowthBeforeTax: number;
  superEarningsTax: number;
  superGrowth: number;
  /** Employer (super guarantee) plus salary sacrifice, before contributions tax. */
  concessionalContributions: number;
  contributionsTax: number;
  /** After-tax contributions: no tax on the way in. */
  nonConcessionalContributions: number;
  superContributions: number;
  superWithdrawals: number;
  shortfall: number;
}

/**
 * One year's cash flow, applied to `balances` in place. Flows are spread
 * evenly over the year, so a balance earns on its opening value plus half the
 * year's net flow.
 */
function yearFlows(args: YearFlowArgs): YearFlows {
  const { inputs, year, retired, balances } = args;
  const count = inputs.people.length;
  const salaries: number[] = [];
  const taxable: number[] = [];
  const sacrifices: number[] = [];
  const concessional: number[] = [];
  const superIn: number[] = [];
  const contributionsTaxes: number[] = [];
  const nonConcessionals: number[] = [];
  let incomeTaxTotal = 0;
  let surchargeTotal = 0;
  let division293Total = 0;
  let afterTax = 0;
  let nonConcessionalTotal = 0;
  let otherIncomeTotal = 0;
  let salaryChangesTotal = 0;
  let otherIncomeChangesTotal = 0;
  const others: number[] = [];
  const salaryChanges: number[] = [];
  const otherChanges: number[] = [];
  const incomeTaxes: number[] = [];
  const investmentTaxes: number[] = [];
  const investmentGrowths: number[] = [];
  const surcharges: number[] = [];
  const division293s: number[] = [];
  const superGrowths: number[] = [];
  const superGrowthsBeforeTax: number[] = [];
  const superEarningsTaxes: number[] = [];

  for (let i = 0; i < count; i++) {
    const person = inputs.people[i];
    const salary = retired ? 0 : args.salaryFor(i, year);
    const employer = Math.min(
      inputs.concessionalCap,
      salary * person.employerSuperRate,
    );
    const sacrifice = Math.max(
      0,
      Math.min(
        inputs.concessionalCap - employer,
        salary * person.salarySacrificeRate,
      ),
    );
    const nonConcessional = salary * person.nonConcessionalRate;
    const other = args.otherIncomeFor(i, year);

    salaries.push(salary);
    taxable.push(salary - sacrifice + other);
    sacrifices.push(sacrifice);
    concessional.push(employer + sacrifice);
    const contributionTax = contributionsTax(employer + sacrifice, inputs);
    contributionsTaxes.push(contributionTax);
    nonConcessionals.push(nonConcessional);
    superIn.push(employer + sacrifice - contributionTax + nonConcessional);
    nonConcessionalTotal += nonConcessional;
    otherIncomeTotal += other;
    others.push(other);
    salaryChanges.push(salary - (retired ? 0 : Math.max(0, person.salary)));
    otherChanges.push(other - person.otherIncome);
    salaryChangesTotal += salaryChanges[i];
    otherIncomeChangesTotal += otherChanges[i];
  }

  for (let i = 0; i < count; i++) {
    const base = taxable[i];
    const tax = incomeTax(base, inputs.taxBrackets, inputs.medicareLevyRate);
    incomeTaxes.push(tax);
    incomeTaxTotal += tax;
    afterTax += base - tax;
  }

  const cash = afterTax - nonConcessionalTotal - args.expenses - args.mortgage;
  const nonSuperFlow = new Array<number>(count).fill(0);
  const superOut = new Array<number>(count).fill(0);
  let shortfall = 0;

  if (cash >= 0) {
    const share = count > 1 ? inputs.firstPersonInvestmentShare : 1;
    nonSuperFlow[0] = cash * share;
    if (count > 1) nonSuperFlow[1] = cash * (1 - share);
  } else {
    let remaining = -cash;
    remaining = drawLargestFirst(
      balances.nonSuper,
      nonSuperFlow,
      remaining,
      -1,
    );
    if (args.superAccessible) {
      remaining = drawLargestFirst(balances.super, superOut, remaining, 1);
    }
    shortfall += remaining;
  }

  let investmentTaxTotal = 0;
  let investmentGrowthTotal = 0;
  let superGrowthTotal = 0;
  let deficit = 0;
  const mix = inputs.returnMix;
  const taxableInvestment = new Array<number>(count).fill(0);
  for (let i = 0; i < count; i++) {
    const start = balances.nonSuper[i];
    const earnings = Math.max(0, start + nonSuperFlow[i] / 2) * args.growth;
    const withdrawn = Math.max(0, -nonSuperFlow[i]);
    const realisedGain = withdrawn * inputs.withdrawalGainShare;
    taxableInvestment[i] =
      earnings * taxableShare(mix, inputs.frankingCreditRate) +
      realisedGain * 0.5;
    // The person's own tax with the investment income added, less their tax
    // without it, less the franking credits it carries (refundable, so the
    // result can be negative). Working it through the brackets taxes each
    // dollar at the rate of the bracket it lands in, tax-free threshold
    // included, rather than all of it at the top dollar's marginal rate.
    const tax =
      incomeTax(
        taxable[i] + taxableInvestment[i],
        inputs.taxBrackets,
        inputs.medicareLevyRate,
      ) -
      incomeTaxes[i] -
      earnings * frankingCreditShare(mix, inputs.frankingCreditRate);
    investmentTaxTotal += tax;
    investmentGrowthTotal += earnings;
    investmentTaxes.push(tax);
    investmentGrowths.push(earnings);
    const end = start + nonSuperFlow[i] + earnings - tax;
    if (end < 0) deficit += -end;
    balances.nonSuper[i] = roundMoney(Math.max(0, end));
  }

  // The Medicare levy surcharge and Division 293 test the whole year's
  // income, the taxable part of the investment return included, so they are
  // worked out once that return is known and paid from savings. The
  // surcharge's income adds salary sacrifice (reportable super
  // contributions); a couple is tested on their combined income.
  const surchargeIncomes = taxable.map(
    (t, i) => t + taxableInvestment[i] + sacrifices[i],
  );
  const householdSurchargeIncome = sum(surchargeIncomes);
  for (let i = 0; i < count; i++) {
    const income = taxable[i] + taxableInvestment[i];
    const rate = medicareSurchargeRate(
      count > 1 ? householdSurchargeIncome : surchargeIncomes[i],
      inputs.medicareLevySurcharge,
    );
    const surcharge = income > 0 ? income * rate : 0;
    const div293 = division293Tax(income, concessional[i], inputs.division293);
    surchargeTotal += surcharge;
    division293Total += div293;
    surcharges.push(surcharge);
    division293s.push(div293);
    const end = balances.nonSuper[i] - surcharge - div293;
    if (end < 0) deficit += -end;
    balances.nonSuper[i] = roundMoney(Math.max(0, end));
  }

  // Tax on the year's last outside-super draw can leave a deficit: super
  // covers it once it can be reached, otherwise it is a shortfall.
  if (deficit > 0 && args.superAccessible) {
    const available = balances.super.map((b, i) =>
      Math.max(0, b - superOut[i]),
    );
    deficit = drawLargestFirst(available, superOut, deficit, 1);
  }
  shortfall += deficit;

  for (let i = 0; i < count; i++) {
    const superStart = balances.super[i];
    const superNet = superIn[i] - superOut[i];
    const superBeforeTax = Math.max(0, superStart + superNet / 2) * args.growth;
    const superTax = superBeforeTax * inputs.superEarningsTaxRate;
    const superEarnings = superBeforeTax - superTax;
    superGrowthTotal += superEarnings;
    superGrowths.push(superEarnings);
    superGrowthsBeforeTax.push(superBeforeTax);
    superEarningsTaxes.push(superTax);
    balances.super[i] = roundMoney(
      Math.max(0, superStart + superNet + superEarnings),
    );
  }

  return {
    people: inputs.people.map((_p, i) => ({
      salary: salaries[i],
      otherIncome: others[i],
      salaryChanges: salaryChanges[i],
      otherIncomeChanges: otherChanges[i],
      salarySacrifice: sacrifices[i],
      incomeTax: incomeTaxes[i],
      medicareLevySurcharge: surcharges[i],
      division293Tax: division293s[i],
      investmentTax: investmentTaxes[i],
      investmentGrowth: investmentGrowths[i],
      investmentIncomeTaxable: taxableInvestment[i],
      superGrowthBeforeTax: superGrowthsBeforeTax[i],
      superEarningsTax: superEarningsTaxes[i],
      superGrowth: superGrowths[i],
      concessionalContributions: concessional[i],
      contributionsTax: contributionsTaxes[i],
      nonConcessionalContributions: nonConcessionals[i],
      superContributions: superIn[i],
      superWithdrawals: superOut[i],
      invested: nonSuperFlow[i],
    })),
    salary: sum(salaries),
    otherIncome: otherIncomeTotal,
    salaryChanges: salaryChangesTotal,
    otherIncomeChanges: otherIncomeChangesTotal,
    salarySacrifice: sum(sacrifices),
    incomeTax: incomeTaxTotal,
    medicareLevySurcharge: surchargeTotal,
    division293Tax: division293Total,
    investmentTax: investmentTaxTotal,
    investmentGrowth: investmentGrowthTotal,
    investmentIncomeTaxable: sum(taxableInvestment),
    superGrowthBeforeTax: sum(superGrowthsBeforeTax),
    superEarningsTax: sum(superEarningsTaxes),
    superGrowth: superGrowthTotal,
    concessionalContributions: sum(concessional),
    contributionsTax: sum(contributionsTaxes),
    nonConcessionalContributions: sum(nonConcessionals),
    superContributions: sum(superIn),
    superWithdrawals: sum(superOut),
    shortfall,
  };
}

/**
 * Takes up to `amount` from `pool`, largest balance first, adding each draw to
 * `flows` times `sign` (-1 where `flows` are net flows, 1 where they are
 * outflows). Returns what could not be drawn.
 */
function drawLargestFirst(
  pool: number[],
  flows: number[],
  amount: number,
  sign: 1 | -1,
): number {
  const order = pool
    .map((balance, index) => ({ balance, index }))
    .sort((a, b) => b.balance - a.balance);
  let remaining = amount;
  for (const { balance, index } of order) {
    if (remaining <= 0) break;
    const take = Math.min(Math.max(0, balance), remaining);
    remaining -= take;
    flows[index] += sign * take;
  }
  return remaining;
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
