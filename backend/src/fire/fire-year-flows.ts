import { roundMoney, sumMoney } from "../common/round.util";
import { agePensionFor, assessableAssets } from "./fire-age-pension";
import {
  afterBuying,
  afterSelling,
  CGT_DISCOUNT_TAXABLE,
  CGT_REFORM_YEAR,
  GainState,
  minimumGainsTax,
  openingGainState,
  RealisedGain,
  realisedByWithdrawal,
  shareBeforeReform,
  startGainYear,
} from "./fire-cgt";
import { ResolvedFireInputs } from "./fire-defaults";
import { minimumWithdrawalRate } from "./fire-super-minimum";
import {
  birthYear,
  contributionsTax,
  division293Tax,
  frankingCreditShare,
  incomeTax,
  medicareSurchargeRate,
  nominalInTodaysDollars,
  taxableShare,
} from "./fire-tax";

/** From this age super can move to pension phase without retiring. */
const UNRESTRICTED_SUPER_AGE = 65;

/** What the household holds between years, one entry per person. */
export interface FireState {
  nonSuper: number[];
  super: number[];
  /**
   * The part of `super` still taxed as accumulation once the person is in
   * pension phase: what the transfer balance cap kept out. null before then,
   * when all of it is.
   */
  superAccumulation: (number | null)[];
  gains: GainState[];
}

export function openingState(inputs: ResolvedFireInputs): FireState {
  return {
    nonSuper: inputs.people.map((p) => p.nonSuperBalance),
    super: inputs.people.map((p) => p.superBalance),
    superAccumulation: inputs.people.map(() => null),
    gains: inputs.people.map((p) =>
      openingGainState(p.nonSuperBalance, inputs.withdrawalGainShare),
    ),
  };
}

export function copyState(state: FireState): FireState {
  return {
    nonSuper: [...state.nonSuper],
    super: [...state.super],
    superAccumulation: [...state.superAccumulation],
    gains: [...state.gains],
  };
}

/** Whether a person's super is in pension phase in `year`. */
function inPensionPhase(
  age: number,
  retired: boolean,
  superAccessible: boolean,
): boolean {
  return superAccessible && (retired || age >= UNRESTRICTED_SUPER_AGE);
}

export interface YearFlowArgs {
  inputs: ResolvedFireInputs;
  year: number;
  /** True for the projection's first year, whose figures need no deflating. */
  isFirstYear: boolean;
  retired: boolean;
  /** Whether each person has reached their own preservation age. */
  superAccessible: boolean[];
  growth: number;
  balances: FireState;
  salaryFor: (person: number, year: number) => number;
  otherIncomeFor: (person: number, year: number) => number;
  expenses: number;
  mortgage: number;
  /** Per person, money outside super offsetting a home loan: it earns nothing. */
  idleCash: number[];
  /** Untaxed money received this year, such as an inheritance. */
  oneOff: number;
  /** Spend any surplus and make no voluntary super contribution. */
  stopSaving: boolean;
}

/** One person's unrounded part of `YearFlows`. */
interface PersonFlows {
  salary: number;
  otherIncome: number;
  agePension: number;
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
   * halved) and the taxable gain realised by a withdrawal.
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
  superMinimumWithdrawal: number;
  /** Net flow into investments outside super (negative: drawn). */
  invested: number;
}

export interface YearFlows {
  people: PersonFlows[];
  salary: number;
  otherIncome: number;
  agePension: number;
  agePensionAssets: number;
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
   * halved) and the taxable gain realised by a withdrawal.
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
  superMinimumWithdrawal: number;
  shortfall: number;
}

/**
 * One year's cash flow, applied to `balances` in place. Flows are spread
 * evenly over the year, so a balance earns on its opening value plus half the
 * year's net flow.
 */
export function yearFlows(args: YearFlowArgs): YearFlows {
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
    const salary = args.salaryFor(i, year);
    // Part-time pay after FIRE brings the employer's super and no more.
    const voluntary = !retired && !args.stopSaving;
    const employer = Math.min(
      inputs.concessionalCap,
      salary * person.employerSuperRate,
    );
    const sacrifice = Math.max(
      0,
      Math.min(
        inputs.concessionalCap - employer,
        voluntary ? salary * person.salarySacrificeRate : 0,
      ),
    );
    const nonConcessional = voluntary ? salary * person.nonConcessionalRate : 0;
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
    salaryChanges.push(retired ? 0 : salary - Math.max(0, person.salary));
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

  // Tested on what the household holds as the year opens.
  const ages = inputs.people.map((p) => year - birthYear(p));
  const pensionPhase = ages.map((age, i) =>
    inPensionPhase(age, retired, args.superAccessible[i]),
  );
  const tested = {
    ages,
    nonSuper: sum(balances.nonSuper),
    assessedSuper: sum(
      balances.super.filter(
        (_b, i) =>
          pensionPhase[i] || ages[i] >= inputs.agePension.qualifyingAge,
      ),
    ),
    salaries,
    otherIncomes: others,
  };
  const pensions = agePensionFor(inputs.agePension, tested);
  const agePensionAssets =
    inputs.agePension.applies &&
    ages.some((age) => age >= inputs.agePension.qualifyingAge)
      ? assessableAssets(inputs.agePension, tested)
      : 0;
  afterTax += sum(pensions);

  // What pension phase must pay out, whether or not the household needs it.
  // The transfer balance cap is tested once, on what moves across; growth
  // after that stays in pension phase however large it gets.
  const minimumOut = balances.super.map((held, i) => {
    if (!pensionPhase[i]) return 0;
    const accumulation =
      balances.superAccumulation[i] ??
      Math.max(0, held - inputs.transferBalanceCap);
    balances.superAccumulation[i] = accumulation;
    return (
      Math.max(0, held - accumulation) *
      minimumWithdrawalRate(inputs.superMinimumWithdrawals, ages[i])
    );
  });

  const balance =
    afterTax +
    args.oneOff -
    nonConcessionalTotal -
    args.expenses -
    args.mortgage;
  // Coasting spends what is left of the pay; a one-off amount is still kept.
  const kept = args.stopSaving
    ? Math.min(balance, Math.max(0, args.oneOff))
    : balance;
  // The minimum withdrawals pay the bills first; what is left of them is
  // invested outside super with any other surplus.
  const cash = kept + sum(minimumOut);
  const nonSuperFlow = new Array<number>(count).fill(0);
  const superOut = [...minimumOut];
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
    remaining = drawLargestFirst(
      reachable(balances.super, args.superAccessible).map(
        (b, i) => b - minimumOut[i],
      ),
      superOut,
      remaining,
      1,
    );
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
    const earnings =
      Math.max(0, start + nonSuperFlow[i] / 2 - (args.idleCash[i] ?? 0)) *
      args.growth;
    const withdrawn = Math.max(0, -nonSuperFlow[i]);
    const indexing = inputs.capitalGains.indexationFrom2027;
    let sold: RealisedGain;
    // Gains the portfolio realises along the way: `taxableShare` halves the
    // discounted ones, so under indexation the other half goes back in. The
    // return is already net of inflation, as an indexed gain is.
    let indexedInReturn = 0;
    if (indexing) {
      balances.gains[i] = startGainYear(
        balances.gains[i],
        year,
        args.isFirstYear,
        start,
        args.growth,
        inputs.inflationRate,
      );
      sold = realisedByWithdrawal(balances.gains[i], year, start, withdrawn);
      indexedInReturn =
        Math.max(0, earnings) *
        mix.discountedGains *
        (1 - shareBeforeReform(year));
    } else {
      sold = {
        taxable: withdrawn * inputs.withdrawalGainShare * CGT_DISCOUNT_TAXABLE,
        indexed: 0,
      };
    }
    // A loss is not paid out: it brings no negative income and takes back no
    // franking credit. It shrinks the gain left to tax on what is sold later.
    const paidOut = Math.max(0, earnings);
    taxableInvestment[i] =
      paidOut * taxableShare(mix, inputs.frankingCreditRate) +
      indexedInReturn * (1 - CGT_DISCOUNT_TAXABLE) +
      sold.taxable;
    const indexedGain = indexedInReturn + sold.indexed;
    const income = taxable[i] + taxableInvestment[i];
    const minimumTax = minimumGainsTax(
      indexedGain,
      incomeTax(income, inputs.taxBrackets, 0) -
        incomeTax(income - indexedGain, inputs.taxBrackets, 0),
      pensions[i] > 0,
      inputs.capitalGains,
    );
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
      paidOut * frankingCreditShare(mix, inputs.frankingCreditRate) +
      minimumTax;
    investmentTaxTotal += tax;
    investmentGrowthTotal += earnings;
    investmentTaxes.push(tax);
    investmentGrowths.push(earnings);
    const end = start + nonSuperFlow[i] + earnings - tax;
    if (end < 0) deficit += -end;
    balances.nonSuper[i] = roundMoney(Math.max(0, end));
    if (indexing) {
      // The 2027 base is the mid-year value, which already holds the first
      // half of the year's return.
      const sinceRebased = year === CGT_REFORM_YEAR ? 0.5 : 1;
      const reinvested =
        paidOut * (1 - mix.unrealisedGains) * sinceRebased - Math.min(0, tax);
      const held = start + nonSuperFlow[i] + earnings - Math.min(0, tax);
      balances.gains[i] = afterSelling(
        afterBuying(
          afterSelling(balances.gains[i], start > 0 ? withdrawn / start : 0),
          Math.max(0, nonSuperFlow[i]) + reinvested,
        ),
        // Paying the tax sells some more, without a gain of its own.
        held > 0 ? Math.max(0, tax) / held : 0,
      );
    }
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
    const before = balances.nonSuper[i];
    const end = before - surcharge - div293;
    balances.gains[i] = afterSelling(
      balances.gains[i],
      before > 0 ? (surcharge + div293) / before : 0,
    );
    if (end < 0) deficit += -end;
    balances.nonSuper[i] = roundMoney(Math.max(0, end));
  }

  // Tax can leave one person's savings overdrawn. The household pays it: the
  // other's savings first, then super that can be reached, else a shortfall.
  if (deficit > 0) {
    const taken = new Array<number>(count).fill(0);
    const held = [...balances.nonSuper];
    deficit = drawLargestFirst(held, taken, deficit, 1);
    for (let i = 0; i < count; i++) {
      if (taken[i] === 0) continue;
      balances.nonSuper[i] = roundMoney(held[i] - taken[i]);
      balances.gains[i] = afterSelling(balances.gains[i], taken[i] / held[i]);
    }
  }
  if (deficit > 0) {
    const available = reachable(balances.super, args.superAccessible).map(
      (b, i) => Math.max(0, b - superOut[i]),
    );
    deficit = drawLargestFirst(available, superOut, deficit, 1);
  }
  shortfall += deficit;

  let overdrawn = 0;

  for (let i = 0; i < count; i++) {
    const superStart = balances.super[i];
    const superNet = superIn[i] - superOut[i];
    // Contributions go into accumulation, and withdrawals beyond the minimum,
    // which only pension phase can pay, come out of it first: it is the part
    // whose earnings are taxed.
    const accumulationStart = balances.superAccumulation[i] ?? superStart;
    const accumulationNet = Math.max(
      superNet + minimumOut[i],
      -accumulationStart,
    );
    const averageHeld = Math.max(0, superStart + superNet / 2);
    const averageAccumulation = Math.min(
      averageHeld,
      Math.max(0, accumulationStart + accumulationNet / 2),
    );
    const accumulationGrowth = averageAccumulation * args.growth;
    const pensionGrowth = (averageHeld - averageAccumulation) * args.growth;
    const superBeforeTax = accumulationGrowth + pensionGrowth;
    // The tax is on what the fund earns, inflation included.
    const taxed = nominalInTodaysDollars(args.growth, inputs.inflationRate);
    const accumulationTax =
      averageAccumulation * taxed * inputs.superAccumulationTaxRate;
    const superTax =
      accumulationTax +
      (averageHeld - averageAccumulation) * taxed * inputs.superEarningsTaxRate;
    const superEarnings = superBeforeTax - superTax;
    superGrowthTotal += superEarnings;
    superGrowths.push(superEarnings);
    superGrowthsBeforeTax.push(superBeforeTax);
    superEarningsTaxes.push(superTax);
    const superEnd = superStart + superNet + superEarnings;
    if (superEnd < 0) overdrawn += -superEnd;
    balances.super[i] = roundMoney(Math.max(0, superEnd));
    if (balances.superAccumulation[i] !== null) {
      balances.superAccumulation[i] = Math.min(
        balances.super[i],
        Math.max(
          0,
          accumulationStart +
            accumulationNet +
            accumulationGrowth -
            accumulationTax,
        ),
      );
    }
  }

  // Super that fell in value while being drawn down can run out before the
  // year's withdrawals are paid. Savings make it good first, which gives back
  // a minimum withdrawal that was invested rather than spent; then the other
  // person's super, else a shortfall.
  if (overdrawn > 0) {
    const sold = new Array<number>(count).fill(0);
    const held = [...balances.nonSuper];
    overdrawn = drawLargestFirst(held, sold, overdrawn, 1);
    for (let i = 0; i < count; i++) {
      if (sold[i] === 0) continue;
      balances.nonSuper[i] = roundMoney(held[i] - sold[i]);
      balances.gains[i] = afterSelling(balances.gains[i], sold[i] / held[i]);
    }
  }
  if (overdrawn > 0) {
    const taken = new Array<number>(count).fill(0);
    shortfall += drawLargestFirst(
      reachable(balances.super, args.superAccessible),
      taken,
      overdrawn,
      1,
    );
    for (let i = 0; i < count; i++) {
      if (taken[i] === 0) continue;
      balances.super[i] = roundMoney(balances.super[i] - taken[i]);
      const accumulation = balances.superAccumulation[i];
      if (accumulation !== null) {
        balances.superAccumulation[i] = Math.max(0, accumulation - taken[i]);
      }
    }
  }

  return {
    people: inputs.people.map((_p, i) => ({
      salary: salaries[i],
      otherIncome: others[i],
      agePension: pensions[i],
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
      superMinimumWithdrawal: minimumOut[i],
      invested: nonSuperFlow[i],
    })),
    salary: sum(salaries),
    otherIncome: otherIncomeTotal,
    agePension: sum(pensions),
    agePensionAssets,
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
    superMinimumWithdrawal: sum(minimumOut),
    shortfall,
  };
}

/** Each balance, or 0 where its owner cannot reach it yet. */
function reachable(balances: number[], accessible: boolean[]): number[] {
  return balances.map((b, i) => (accessible[i] ? b : 0));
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

function sum(values: number[]): number {
  return sumMoney(values);
}
