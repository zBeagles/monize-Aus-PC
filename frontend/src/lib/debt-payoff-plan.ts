/**
 * Every debt projected together (docs/specs/debt-payoff-planner.md).
 *
 * No interest is calculated here: each debt is priced by
 * `generateLoanSchedule`, so the planner agrees with the loan pages, offsets
 * and daily accrual included. What this module adds is where money goes. Extra
 * money, and the repayments of finished debts, are handed to the first unpaid
 * debt in the plan's order as dated lump sums. Payoffs are processed earliest
 * first, and money is only ever added on or after the payoff that freed it, so
 * a repayment already projected never changes.
 */

import {
  advanceDate,
  generateLoanSchedule,
  isDebtOutstanding,
  isoDay,
  type LoanScheduleInput,
  type LoanScheduleResult,
  type LumpSum,
} from '@/lib/loan-schedule';
import { roundMoney, sumMoney } from '@/lib/format';
import { parseLocalDate } from '@/lib/utils';

export type PayoffStrategy = 'MINIMUM' | 'AVALANCHE' | 'SNOWBALL';

/** How far ahead a finished debt's repayment keeps being handed on. */
const HORIZON_YEARS = 50;

export interface PlanDebt {
  id: string;
  /** The debt as the loan pages would project it, with no extra repayments. */
  input: LoanScheduleInput;
}

export interface PlannedDebt {
  id: string;
  /** Position in the payoff order, from 1; null for minimum repayments. */
  order: number | null;
  /** The date it is cleared; null when the projection does not clear it. */
  payoffDate: string | null;
  /** Interest from today; null when it is not cleared. */
  interest: number | null;
  /** The repayment does not cover the interest. */
  neverAmortizes: boolean;
  /** Set when a fixed-rate period ends the repayments with debt still owed. */
  repaymentsStop?: { date: string; balance: number };
}

export interface PayoffPlan {
  strategy: PayoffStrategy;
  debts: PlannedDebt[];
  /** The last payoff date; null unless every debt is cleared. */
  debtFreeDate: string | null;
  /** Interest across the debts; null unless every debt is cleared. */
  totalInterest: number | null;
}

export interface PlanOptions {
  strategy: PayoffStrategy;
  /** Extra repayment a month, ignored for `MINIMUM`. */
  extraMonthly: number;
  todayYmd: string;
  /** Money precision of the debts' currency. */
  decimals: number;
}

const isCovered = ({ input }: PlanDebt, balance: number) =>
  (input.offsetBalance ?? 0) > 0 && !isDebtOutstanding(balance - input.offsetBalance!);

/** The order money is sent in. A debt its offset covers charges nothing. */
export function orderDebts(
  debts: readonly PlanDebt[],
  strategy: PayoffStrategy,
  offsetLast = false,
): PlanDebt[] {
  const effectiveRate = (debt: PlanDebt) =>
    isCovered(debt, debt.input.startingBalance) ? 0 : debt.input.annualRate;
  const last = (debt: PlanDebt) => Number(offsetLast && (debt.input.offsetBalance ?? 0) > 0);
  return [...debts].sort((a, b) => {
    const byBalance = a.input.startingBalance - b.input.startingBalance;
    if (strategy === 'SNOWBALL') return byBalance || effectiveRate(b) - effectiveRate(a);
    return last(a) - last(b) || effectiveRate(b) - effectiveRate(a) || byBalance;
  });
}

function project(debt: PlanDebt, lumps: readonly LumpSum[]): LoanScheduleResult {
  if (lumps.length === 0) return generateLoanSchedule(debt.input);
  // A LINEAR mortgage set to lower its instalment would otherwise shrink its
  // repayment as extra lands, and the plan would spend less each month. Where
  // the constant principal is unknown (or INTEREST_ONLY) the account's own
  // rule stands.
  const mode = debt.input.methodTerms?.constantPrincipal ? ('SHORTEN_TERM' as const) : undefined;
  return generateLoanSchedule({
    ...debt.input,
    overpayments: { lumpSums: mode ? lumps.map((l) => ({ ...l, mode })) : [...lumps] },
  });
}

/** `amount` on every step of `frequency` after `fromYmd`, up to the horizon. */
function datedStream(
  fromYmd: string,
  frequency: LoanScheduleInput['frequency'],
  amount: number,
  endYmd: string,
): LumpSum[] {
  const stream: LumpSum[] = [];
  let date = advanceDate(parseLocalDate(fromYmd), frequency);
  while (isoDay(date) <= endYmd) {
    stream.push({ date: isoDay(date), amount });
    date = advanceDate(date, frequency);
  }
  return stream;
}

interface PlanEvent {
  debt: PlanDebt;
  date: string;
  /** Paid off, stopped covering its interest, or covered by its offset. */
  kind: 'paid' | 'stalled' | 'covered';
}

/** The earliest thing that changes where money goes. */
function nextEvent(
  open: readonly PlanDebt[],
  schedules: ReadonlyMap<string, LoanScheduleResult>,
  covered: ReadonlySet<string>,
  strategy: PayoffStrategy,
): PlanEvent | null {
  const events = open.flatMap((debt): PlanEvent[] => {
    const { rows, payoffDate, coveredInterest } = schedules.get(debt.id)!;
    const found: PlanEvent[] = [];
    if (payoffDate) found.push({ debt, date: payoffDate, kind: 'paid' });
    else if (
      (!coveredInterest || debt.input.repaymentsStopDate) &&
      rows.length > 0
    ) {
      found.push({ debt, date: rows[rows.length - 1].date, kind: 'stalled' });
    }
    if (strategy === 'AVALANCHE' && !covered.has(debt.id)) {
      const row = rows.find((r) => isCovered(debt, r.balance));
      if (row && (!payoffDate || row.date < payoffDate)) {
        found.push({ debt, date: row.date, kind: 'covered' });
      }
    }
    return found;
  });
  return events.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

/**
 * The money a cleared debt releases: its repayment from then on, what its
 * final repayment did not need, and extra money it was handed and did not use.
 */
function releasedMoney(
  debt: PlanDebt,
  schedule: LoanScheduleResult,
  lumps: readonly LumpSum[],
  endYmd: string,
  decimals: number,
): LumpSum[] {
  const rows = schedule.rows;
  const last = rows[rows.length - 1];
  const payoff = last.date;
  // A LINEAR or INTEREST_ONLY final row can carry the whole balance (a
  // balloon), which is not a repayment that recurs. The one before it is; with
  // no row before it, only the interest and the constant principal are.
  const repayment =
    schedule.levelInstallment === false
      ? (rows[rows.length - 2]?.payment ??
        roundMoney(
          last.payment -
            last.principal +
            Math.min(last.principal, debt.input.methodTerms?.constantPrincipal ?? 0),
          decimals,
        ))
      : schedule.finalPaymentAmount;
  const handed = sumMoney(
    lumps.filter((l) => l.date <= payoff).map((l) => l.amount),
    decimals,
  );
  const used = sumMoney(rows.map((r) => r.extraPrincipal), decimals);
  const residue = roundMoney(
    Math.max(0, handed - used) + Math.max(0, repayment - last.payment),
    decimals,
  );
  return [
    ...(residue > 0 ? [{ date: payoff, amount: residue }] : []),
    ...lumps.filter((l) => l.date > payoff),
    ...datedStream(payoff, debt.input.frequency, repayment, endYmd),
  ];
}

export function planDebtPayoff(debts: readonly PlanDebt[], options: PlanOptions): PayoffPlan {
  const byRate = runPlan(debts, options, false);
  if (options.strategy !== 'AVALANCHE' || !debts.some((d) => (d.input.offsetBalance ?? 0) > 0)) {
    return byRate;
  }
  // Extra paid into a loan with an offset saves interest only until the loan
  // would have reached the offset anyway, which can be months: its rate then
  // overstates the saving. Both orders are projected and the cheaper one kept.
  const offsetLast = runPlan(debts, options, true);
  const cheaper =
    byRate.totalInterest !== null &&
    offsetLast.totalInterest !== null &&
    offsetLast.totalInterest < byRate.totalInterest;
  return cheaper ? offsetLast : byRate;
}

function runPlan(
  debts: readonly PlanDebt[],
  options: PlanOptions,
  offsetLast: boolean,
): PayoffPlan {
  const { strategy, todayYmd, decimals } = options;
  const rollsOver = strategy !== 'MINIMUM';
  const ordered = rollsOver ? orderDebts(debts, strategy, offsetLast) : [...debts];
  const lumps = new Map<string, LumpSum[]>(ordered.map((d) => [d.id, []]));
  const schedules = new Map(ordered.map((d) => [d.id, project(d, [])]));

  if (rollsOver) {
    const end = parseLocalDate(todayYmd);
    end.setFullYear(end.getFullYear() + HORIZON_YEARS);
    const endYmd = isoDay(end);

    // A repayment that does not cover the interest from the first row stops the
    // engine before any extra is applied, so money sent there would be lost.
    let open = ordered.filter((d) => schedules.get(d.id)!.rows.length > 0);
    // Debts whose offset accounts now cover what is owed: extra money saves no
    // interest there, so it moves on (highest rate first only).
    const covered = new Set(
      strategy === 'AVALANCHE'
        ? open.filter((d) => isCovered(d, d.input.startingBalance)).map((d) => d.id)
        : [],
    );
    let pool: LumpSum[] =
      options.extraMonthly > 0
        ? datedStream(todayYmd, 'MONTHLY', options.extraMonthly, endYmd)
        : [];

    while (open.length > 0) {
      if (pool.length > 0) {
        const target = open.find((d) => !covered.has(d.id)) ?? open[0];
        const merged = [...lumps.get(target.id)!, ...pool].sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        lumps.set(target.id, merged);
        schedules.set(target.id, project(target, merged));
        pool = [];
      }
      const event = nextEvent(open, schedules, covered, strategy);
      if (!event) break;
      const { debt, date, kind } = event;
      const own = lumps.get(debt.id)!;
      if (kind === 'paid') {
        pool = releasedMoney(debt, schedules.get(debt.id)!, own, endYmd, decimals);
      } else {
        // Money dated after the event moves on; what came before stays.
        pool = own.filter((l) => l.date > date);
      }
      if (kind === 'covered') {
        covered.add(debt.id);
        const kept = own.filter((l) => l.date <= date);
        lumps.set(debt.id, kept);
        schedules.set(debt.id, project(debt, kept));
      } else {
        open = open.filter((d) => d.id !== debt.id);
      }
    }
  }

  const planned: PlannedDebt[] = ordered.map((debt, index) => {
    const schedule = schedules.get(debt.id)!;
    return {
      id: debt.id,
      order: rollsOver ? index + 1 : null,
      payoffDate: schedule.paidOff ? schedule.payoffDate : null,
      interest: schedule.paidOff ? roundMoney(schedule.totalInterest, decimals) : null,
      neverAmortizes: !schedule.coveredInterest,
      ...(schedule.stoppedBalance != null && debt.input.repaymentsStopDate
        ? {
            repaymentsStop: {
              date: debt.input.repaymentsStopDate,
              balance: schedule.stoppedBalance,
            },
          }
        : {}),
    };
  });
  const complete = planned.length > 0 && planned.every((d) => d.payoffDate !== null);
  return {
    strategy,
    debts: planned,
    debtFreeDate: complete
      ? planned.map((d) => d.payoffDate!).sort()[planned.length - 1]
      : null,
    totalInterest: complete ? sumMoney(planned.map((d) => d.interest!), decimals) : null,
  };
}
