import { seededNormal } from "../common/helpers/seeded-random";
import { roundMoney, sumMoney } from "../common/round.util";
import {
  FireAnalysis,
  FireAnalysisOptions,
  FireInputs,
  FireOutcome,
  FireRandomResult,
  FireTargets,
  FireWithdrawalRate,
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
import { copyState, FireState, openingState } from "./fire-year-flows";

/**
 * What-if runs of a scenario that stops full-time work in a chosen year
 * (docs/specs/fire-projection.md, section 10). Every answer comes from running
 * the planner's own years, taxes and Age Pension included, never from a rule
 * of thumb. "Lasts" means no year from the retirement year to the age super
 * must last to goes short.
 */

/** Years after stopping work at which the crash is tried. */
export const CRASH_DELAYS = [0, 5, 10] as const;
export const RANDOM_RUNS = 1000;
/**
 * The 2022 inflation shock, to the year world shares were back after inflation:
 * [share return, inflation] in percent. MSCI World gross total return in US
 * dollars and US CPI, annual average change (Federal Reserve Bank of
 * Minneapolis). Bundled, so the planner looks nothing up.
 */
export const INFLATION_SHOCK: ReadonlyArray<readonly [number, number]> = [
  [-17.73, 8.0],
  [24.42, 4.1],
  [19.19, 2.9],
];
/** The shares of the random runs a withdrawal rate is worked out for. */
export const LASTING_CHANCES = [0.99, 0.95, 0.9, 0.8, 0.5] as const;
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
  const shockReturns = INFLATION_SHOCK.map(
    ([shares, inflation]) => (1 + shares / 100) / (1 + inflation / 100) - 1,
  );
  const shares = realShareReturns();
  const sequences: (FireOutcome & { marketYear: number })[] = [];
  // What is not in shares keeps pace with inflation and no more.
  const pastGrowth = (first: number) => (i: number) =>
    shares[first + i] * options.shareOfShares;
  for (let first = 0; first + years <= shares.length; first++) {
    sequences.push({
      marketYear: MARKET_HISTORY_START + first,
      ...outcome(retiredWith(pastGrowth(first))),
    });
  }
  const pastMarketsRate =
    sequences.length === 0
      ? null
      : rateOf(
          atRetirement,
          largest((annualExpenses) =>
            sequences.every((_, first) =>
              plan.lastsOn(
                Array.from({ length: years }, (_year, i) =>
                  pastGrowth(first)(i),
                ),
                annualExpenses,
              ),
            ),
          ),
        );

  return {
    retireYear,
    retireAge: retireYear - model.oldestBirthYear,
    endYear,
    expected: outcome(retiredWith(() => undefined)),
    crashes: CRASH_DELAYS.filter((delay) => delay < years).map((delay) => ({
      crashYear: retireYear + delay,
      ...outcome(retiredWith((i) => (i === delay ? crashGrowth : undefined))),
    })),
    // Then the expected rate; what is not in shares keeps pace with inflation.
    inflationShock: outcome(
      retiredWith((i) =>
        i < shockReturns.length
          ? shockReturns[i] * options.shareOfShares
          : undefined,
      ),
    ),
    history: {
      firstYear: MARKET_HISTORY_START,
      lastYear: MARKET_HISTORY_START + shares.length - 1,
      sequences,
    },
    random: randomRuns(model, plan, options.volatility),
    targets: findTargets(model, plan, pastMarketsRate),
  };
}

/** The scenario with its retirement year fixed, and the balances it gets there with. */
function createPlan(model: FireModel, retireYear: number) {
  const endYear = model.endYearFor(retireYear);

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

  /** Whether retiring lasts with these yearly returns and this spending. */
  const lastsOn = (growths: number[], annualExpenses: number): boolean => {
    const s = copyState(atRetirement);
    return growths.every((growth, i) => {
      const year = retireYear + i;
      const overrides = { growth, annualExpenses };
      const { shortfall } = model.step(s, year, retireYear, overrides);
      return shortfall <= SHORTFALL_EPSILON;
    });
  };

  const opening = openingState(model.inputs);
  const atRetirement = run(
    opening,
    model.startYear,
    undefined,
    retireYear,
  ).state;
  return { retireYear, endYear, run, lastsOn, opening, atRetirement };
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
  const years = Array.from(
    { length: plan.endYear - plan.retireYear },
    (_, i) => plan.retireYear + i,
  );
  const futures = Array.from({ length: RANDOM_RUNS }, () =>
    years.map((year) => {
      const rate = year < model.preservationYear ? bridge : retirement;
      return (1 + rate) * Math.exp(volatility * normal()) - 1;
    }),
  );
  const columns: number[][] = [];
  const ranOutAges: number[] = [];
  const { preservationYear } = model;
  let bridgeLasted = 0;
  for (const growths of futures) {
    const run = plan.run(plan.atRetirement, plan.retireYear, (year) => ({
      growth: growths[year - plan.retireYear],
    }));
    run.balances.forEach((b, year) => (columns[year] ??= []).push(b));
    if (run.ranOutYear === null || run.ranOutYear >= preservationYear) {
      bridgeLasted++;
    }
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
    ratesByChance: ratesByChance(plan, futures),
    // Super already reachable when work stops leaves no years to test.
    untilPreservation:
      preservationYear > plan.retireYear
        ? {
            year: preservationYear,
            lasted: bridgeLasted,
            ratesByChance: ratesByChance(
              plan,
              futures.map((g) =>
                g.slice(0, preservationYear - plan.retireYear),
              ),
            ),
          }
        : null,
  };
}

/**
 * The most yearly spending that lasts in each of `LASTING_CHANCES` of the
 * futures. What each future is already known to stand, or not to, is kept, and
 * the lowest chance is found first, so most futures are run only a few times.
 */
function ratesByChance(
  plan: Plan,
  futures: number[][],
): FireRandomResult["ratesByChance"] {
  const stands = futures.map(() => -1);
  const fails = futures.map(() => Infinity);
  const lastsIn = (growths: number[], i: number, spending: number): boolean => {
    if (spending <= stands[i]) return true;
    if (spending >= fails[i]) return false;
    const lasts = plan.lastsOn(growths, spending);
    if (lasts) stands[i] = spending;
    else fails[i] = spending;
    return lasts;
  };
  let near = mostSpendingOf(plan) ?? 0;
  return [...LASTING_CHANCES]
    .reverse()
    .map((chance) => {
      const spending = largest(
        (amount) =>
          futures.filter((growths, i) => lastsIn(growths, i, amount)).length >=
          chance * futures.length,
        near,
      );
      near = spending ?? 0;
      return { chance, ...rateOf(plan.atRetirement, spending) };
    })
    .reverse();
}

/** The value a share `q` of `values` falls at or below (nearest rank). */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
}

/** What would have to be true for the plan to last, at the expected returns. */
function findTargets(
  model: FireModel,
  plan: Plan,
  pastMarketsRate: FireWithdrawalRate | null,
): FireTargets {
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
  const mostSpending = mostSpendingOf(plan);
  const fireNumber = smallest((amount) =>
    lasts(plan.run(resized(model, atRetirement, amount), retireYear)),
  );

  return {
    extraSavingsAYear,
    extraToday,
    plannedSpending: inputs.annualExpenses,
    mostSpending,
    fireNumber,
    withdrawalRate: rateOf(atRetirement, mostSpending),
    plannedRate: rateOf(atRetirement, inputs.annualExpenses),
    pastMarketsRate,
    expectedThen: roundMoney(held(atRetirement)),
    heldNow: roundMoney(held(opening)),
    coast: coastPoint(model, plan),
  };
}

/** `spending` as a share of everything held in `state`. */
function rateOf(state: FireState, spending: number | null): FireWithdrawalRate {
  const total = held(state);
  return {
    rate: spending === null || total <= 0 ? null : spending / total,
    spending,
  };
}

/** Most yearly spending from the retirement year that lasts, at the expected returns. */
function mostSpendingOf(plan: Plan): number | null {
  return largest(
    (annualExpenses) =>
      plan.run(plan.atRetirement, plan.retireYear, () => ({ annualExpenses }))
        .ranOutYear === null,
  );
}

/** The plan's own safe withdrawal rate when full-time work stops in `retireYear`. */
export function expectedWithdrawalRate(
  model: FireModel,
  retireYear: number,
): FireWithdrawalRate {
  const plan = createPlan(model, retireYear);
  return rateOf(plan.atRetirement, mostSpendingOf(plan));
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

/**
 * The largest whole dollar amount that works; null when not even 0 does. The
 * search spreads out from `near`, so a good guess saves tries and a poor one
 * only costs them.
 */
function largest(
  works: (amount: number) => boolean,
  near: number = SEARCH_LIMIT / 2,
): number | null {
  const guess = Math.min(Math.max(Math.round(near), 0), SEARCH_LIMIT);
  let low = guess;
  let high = guess;
  let spread = Math.max(1, Math.round(guess * 0.08));
  if (works(guess)) {
    while (high < SEARCH_LIMIT) {
      high = Math.min(low + spread, SEARCH_LIMIT);
      if (!works(high)) break;
      low = high;
      spread *= 2;
    }
    if (low === SEARCH_LIMIT) return SEARCH_LIMIT;
  } else {
    if (guess === 0) return null;
    do {
      high = low;
      if (high === 0) return null;
      low = Math.max(0, high - spread);
      spread *= 2;
    } while (!works(low));
  }
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (works(mid)) low = mid;
    else high = mid;
  }
  return low;
}
