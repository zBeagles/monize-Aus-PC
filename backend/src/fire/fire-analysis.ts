import { seededNormal } from "../common/helpers/seeded-random";
import { roundMoney, sumMoney } from "../common/round.util";
import {
  FireAnalysis,
  FireAnalysisOptions,
  FireInputs,
  FireOutcome,
  FireRandomResult,
  FireTargets,
} from "./fire-types";
import { afterBuying } from "./fire-cgt";
import {
  createFireModel,
  FireModel,
  SHORTFALL_EPSILON,
  YearOverrides,
} from "./fire-model";
import { MARKET_HISTORY_START, realShareReturns } from "./fire-market-history";
import { realRate } from "./fire-tax";
import { withdrawalRule } from "./fire-withdrawal-rule";
import { copyState, FireState, openingState } from "./fire-year-flows";

/**
 * What-if runs of a scenario that stops full-time work in a chosen year
 * (docs/specs/fire-projection.md, section 10). Every answer comes from running
 * the planner's own years, taxes and Age Pension included. The safe withdrawal
 * rate's figure is the one rule of thumb, there to compare with. "Lasts" means no year from the retirement year to the age super
 * must last to goes short.
 */

/** Years after stopping work at which the crash is tried. */
export const CRASH_DELAYS = [0, 5, 10] as const;
export const RANDOM_RUNS = 1000;
/** Any fixed number: it only makes a repeated question repeat its answer. */
const RANDOM_SEED = 20270701;
/** The largest amount a search tries before saying there is none. */
export const SEARCH_LIMIT = 10_000_000;

type Overrides = (year: number) => YearOverrides;

interface Run {
  /** First year from `checkFrom` that went short; null when none did. */
  ranOutYear: number | null;
  /** Everything held at the start of each year run, and after the last. */
  balances: number[];
  state: FireState;
}

const held = (s: FireState): number => sumMoney([...s.nonSuper, ...s.super]);

export function analyseFire(
  given: FireInputs,
  startYear: number,
  retireYear: number,
  options: FireAnalysisOptions,
): FireAnalysis {
  const model = createFireModel(given, startYear);
  const plan = createPlan(model, retireYear);
  const { atRetirement, endYear } = plan;
  const years = endYear - retireYear;
  const outcome = (run: Run): FireOutcome => ({
    ranOutYear: run.ranOutYear,
    ranOutAge:
      run.ranOutYear === null ? null : run.ranOutYear - model.oldestBirthYear,
    endBalance: roundMoney(run.balances[run.balances.length - 1]),
  });
  const retiredWith = (growth: (index: number) => number | undefined): Run =>
    plan.run(atRetirement, retireYear, (year) => ({
      growth: growth(year - retireYear),
    }));

  const crashGrowth = realRate(-options.crashFall, model.inputs.inflationRate);
  const shares = realShareReturns();
  const sequences: (FireOutcome & { marketYear: number })[] = [];
  for (let first = 0; first + years <= shares.length; first++) {
    // What is not in shares keeps pace with inflation and no more.
    const run = retiredWith((i) => shares[first + i] * options.shareOfShares);
    sequences.push({
      marketYear: MARKET_HISTORY_START + first,
      ...outcome(run),
    });
  }

  return {
    retireYear,
    retireAge: retireYear - model.oldestBirthYear,
    endYear,
    expected: outcome(retiredWith(() => undefined)),
    crashes: CRASH_DELAYS.filter((delay) => delay < years).map((delay) => ({
      crashYear: retireYear + delay,
      ...outcome(retiredWith((i) => (i === delay ? crashGrowth : undefined))),
    })),
    history: {
      firstYear: MARKET_HISTORY_START,
      lastYear: MARKET_HISTORY_START + shares.length - 1,
      sequences,
    },
    random: randomRuns(model, plan, options.volatility),
    targets: findTargets(model, plan),
  };
}

/** The scenario with its retirement year fixed, and the balances it gets there with. */
function createPlan(model: FireModel, retireYear: number) {
  // Past the age super must last to, the money must last to the horizon
  // instead, as in the projection's own test.
  const endYear =
    retireYear < model.superEndYear
      ? model.superEndYear
      : model.horizonEndYear + 1;

  /** Runs `from` to `to - 1` on a copy of `state`. */
  const run = (
    state: FireState,
    from: number,
    overrides: Overrides = () => ({}),
    to: number = endYear,
    checkFrom: number = retireYear,
  ): Run => {
    const s = copyState(state);
    const balances: number[] = [];
    let ranOutYear: number | null = null;
    for (let year = from; year < to; year++) {
      balances.push(held(s));
      const { shortfall } = model.step(s, year, retireYear, overrides(year));
      if (
        ranOutYear === null &&
        year >= checkFrom &&
        shortfall > SHORTFALL_EPSILON
      ) {
        ranOutYear = year;
      }
    }
    balances.push(held(s));
    return { ranOutYear, balances, state: s };
  };

  const opening = openingState(model.inputs);
  const atRetirement = run(
    opening,
    model.startYear,
    undefined,
    retireYear,
  ).state;
  return { retireYear, endYear, run, opening, atRetirement };
}

type Plan = ReturnType<typeof createPlan>;

/**
 * Random years after stopping work. Each year's return is the phase's own rate
 * times a lognormal shock with median 1, so half of all years beat the rate
 * the owner entered.
 */
function randomRuns(
  model: FireModel,
  plan: Plan,
  volatility: number,
): FireRandomResult {
  const normal = seededNormal(RANDOM_SEED);
  const { bridge, retirement } = model.rates;
  const columns: number[][] = [];
  const ranOutAges: number[] = [];
  for (let i = 0; i < RANDOM_RUNS; i++) {
    const run = plan.run(plan.atRetirement, plan.retireYear, (year) => {
      const rate = year < model.preservationYear ? bridge : retirement;
      return { growth: (1 + rate) * Math.exp(volatility * normal()) - 1 };
    });
    run.balances.forEach((b, year) => (columns[year] ??= []).push(b));
    if (run.ranOutYear !== null) {
      ranOutAges.push(run.ranOutYear - model.oldestBirthYear);
    }
  }
  return {
    runs: RANDOM_RUNS,
    lasted: RANDOM_RUNS - ranOutAges.length,
    medianRanOutAge: ranOutAges.length === 0 ? null : quantile(ranOutAges, 0.5),
    bands: columns.map((values, i) => ({
      year: plan.retireYear + i,
      low: roundMoney(quantile(values, 0.1)),
      middle: roundMoney(quantile(values, 0.5)),
      high: roundMoney(quantile(values, 0.9)),
    })),
  };
}

/** The value a share `q` of `values` falls at or below (nearest rank). */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
}

/** What would have to be true for the plan to last, at the expected returns. */
function findTargets(model: FireModel, plan: Plan): FireTargets {
  const { startYear, inputs } = model;
  const { retireYear, opening, atRetirement } = plan;
  const lasts = (run: Run): boolean => run.ranOutYear === null;
  const working = (year: number): boolean => year < retireYear;

  const extraSavingsAYear = working(startYear)
    ? smallest((amount) =>
        lasts(
          plan.run(opening, startYear, (year) =>
            working(year) ? { extraSavings: amount } : {},
          ),
        ),
      )
    : null;
  const extraToday = smallest((amount) =>
    lasts(plan.run(withExtra(model, opening, amount), startYear)),
  );
  const mostSpending = largest((amount) =>
    lasts(
      plan.run(atRetirement, retireYear, () => ({ annualExpenses: amount })),
    ),
  );
  const fireNumber = smallest((amount) =>
    lasts(plan.run(resized(model, atRetirement, amount), retireYear)),
  );

  return {
    extraSavingsAYear,
    extraToday,
    plannedSpending: inputs.annualExpenses,
    mostSpending,
    fireNumber,
    withdrawalRule: withdrawalRule(inputs),
    expectedThen: roundMoney(held(atRetirement)),
    heldNow: roundMoney(held(opening)),
    coast: coastPoint(model, plan),
  };
}

/**
 * The first year saving could stop, with work carrying on to `retireYear` only
 * to pay the bills and the employer still paying super. null when the plan
 * does not last even with saving all the way.
 */
function coastPoint(model: FireModel, plan: Plan): FireTargets["coast"] {
  const { retireYear, opening } = plan;
  for (let from = model.startYear; from <= retireYear; from++) {
    const saved = plan.run(opening, model.startYear, undefined, from);
    const coasted = plan.run(
      saved.state,
      from,
      (year) => ({ stopSaving: year < retireYear }),
      undefined,
      // Pay that does not cover the bills while coasting is not coasting.
      from,
    );
    if (coasted.ranOutYear === null) {
      return { year: from, balance: roundMoney(held(saved.state)) };
    }
  }
  return null;
}

/** How new or resized outside-super money is shared between the people. */
function sharesOf(model: FireModel, state: FireState): number[] {
  const total = sumMoney(state.nonSuper);
  if (total > 0) return state.nonSuper.map((b) => b / total);
  const first = model.inputs.firstPersonInvestmentShare;
  return state.nonSuper.length > 1 ? [first, 1 - first] : [1];
}

/** `state` with `amount` more invested outside super, at no gain yet. */
function withExtra(
  model: FireModel,
  state: FireState,
  amount: number,
): FireState {
  const shares = sharesOf(model, state);
  return {
    ...state,
    nonSuper: state.nonSuper.map((b, i) => b + amount * shares[i]),
    gains: state.gains.map((g, i) => afterBuying(g, amount * shares[i])),
  };
}

/** `state` with `amount` held in all, inside and outside super in proportion. */
function resized(
  model: FireModel,
  state: FireState,
  amount: number,
): FireState {
  const total = held(state);
  if (total <= 0) return withExtra(model, state, amount);
  const scale = amount / total;
  return {
    nonSuper: state.nonSuper.map((b) => b * scale),
    super: state.super.map((b) => b * scale),
    superAccumulation: state.superAccumulation.map((b) =>
      b === null ? null : b * scale,
    ),
    gains: state.gains.map((g) => ({
      costBase: g.costBase * scale,
      earlierGain: g.earlierGain * scale,
    })),
  };
}

/** The smallest whole dollar amount that works; null when none up to the limit does. */
function smallest(works: (amount: number) => boolean): number | null {
  if (works(0)) return 0;
  if (!works(SEARCH_LIMIT)) return null;
  let low = 0;
  let high = SEARCH_LIMIT;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (works(mid)) high = mid;
    else low = mid;
  }
  return high;
}

/** The largest whole dollar amount that works; null when not even 0 does. */
function largest(works: (amount: number) => boolean): number | null {
  if (!works(0)) return null;
  if (works(SEARCH_LIMIT)) return SEARCH_LIMIT;
  const tooMuch = smallest((amount) => !works(amount));
  return tooMuch === null ? SEARCH_LIMIT : tooMuch - 1;
}
