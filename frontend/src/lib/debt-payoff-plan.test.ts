import { describe, it, expect } from 'vitest';
import { generateLoanSchedule, type LoanScheduleInput } from '@/lib/loan-schedule';
import { orderDebts, planDebtPayoff, type PlanDebt, type PlanOptions } from './debt-payoff-plan';

const TODAY = '2026-01-15';

function debt(id: string, over: Partial<LoanScheduleInput> = {}): PlanDebt {
  return {
    id,
    input: {
      startingBalance: 1000,
      annualRate: 0,
      paymentAmount: 100,
      frequency: 'MONTHLY',
      firstPaymentDate: new Date(2026, 1, 15),
      ...over,
    },
  };
}

const run = (debts: PlanDebt[], over: Partial<PlanOptions> = {}) =>
  planDebtPayoff(debts, {
    strategy: 'SNOWBALL',
    extraMonthly: 100,
    todayYmd: TODAY,
    decimals: 4,
    ...over,
  });

const byId = (plan: ReturnType<typeof run>, id: string) => plan.debts.find((d) => d.id === id)!;

describe('planDebtPayoff', () => {
  const a = debt('a', { startingBalance: 300 });
  const b = debt('b', { startingBalance: 600 });

  it('rolls the extra, the residue and the freed repayment on (spec section 6)', () => {
    const plan = run([b, a]);
    expect(byId(plan, 'a')).toMatchObject({ order: 1, payoffDate: '2026-03-15' });
    expect(byId(plan, 'b')).toMatchObject({ order: 2, payoffDate: '2026-04-15' });
    expect(plan.debtFreeDate).toBe('2026-04-15');
  });

  it('pays only the repayments for the minimum plan', () => {
    const plan = run([a, b], { strategy: 'MINIMUM' });
    expect(byId(plan, 'b')).toMatchObject({ order: null, payoffDate: '2026-07-15' });
  });

  it('agrees with the loan projection when nothing is added', () => {
    const loan = debt('loan', {
      startingBalance: 250000,
      annualRate: 6.2,
      paymentAmount: 800,
      frequency: 'BIWEEKLY',
      offsetBalance: 20000,
      interestAccrual: 'DAILY',
    });
    const own = generateLoanSchedule(loan.input);
    const plan = run([loan], { extraMonthly: 0, strategy: 'AVALANCHE' });
    expect(plan.debtFreeDate).toBe(own.payoffDate);
    expect(plan.totalInterest).toBe(own.totalInterest);
  });

  it('hands on the repayment of a debt that finishes before those ahead of it', () => {
    const big = debt('big', { startingBalance: 2000, annualRate: 20, paymentAmount: 100 });
    const small = debt('small', { startingBalance: 200, annualRate: 5 });
    const rolled = run([big, small], { strategy: 'AVALANCHE', extraMonthly: 0 });
    const alone = run([big, small], { strategy: 'MINIMUM' });
    expect(byId(rolled, 'small').payoffDate).toBe(byId(alone, 'small').payoffDate);
    expect(byId(rolled, 'big').payoffDate! < byId(alone, 'big').payoffDate!).toBe(true);
  });

  it('orders by rate, ranking a debt its offset covers last', () => {
    const offset = debt('offset', { annualRate: 9, offsetBalance: 5000 });
    const card = debt('card', { annualRate: 7 });
    expect(orderDebts([offset, card], 'AVALANCHE').map((d) => d.id)).toEqual(['card', 'offset']);
    expect(orderDebts([debt('x'), a], 'SNOWBALL').map((d) => d.id)).toEqual(['a', 'x']);
  });

  it('withholds the totals when a repayment never covers the interest', () => {
    const stuck = debt('stuck', { startingBalance: 10000, annualRate: 24, paymentAmount: 50 });
    const plan = run([stuck, a], { strategy: 'AVALANCHE' });
    expect(byId(plan, 'stuck')).toMatchObject({ neverAmortizes: true, payoffDate: null });
    expect(byId(plan, 'a').payoffDate).toBe('2026-03-15');
    expect(plan.debtFreeDate).toBeNull();
    expect(plan.totalInterest).toBeNull();
  });

  it('does not hand on a balloon as if it were a repayment', () => {
    const interestOnly = debt('io', {
      startingBalance: 50000,
      annualRate: 9,
      paymentAmount: 0,
      mortgageType: 'INTEREST_ONLY',
      methodTerms: {
        prepaymentMode: 'SHORTEN_TERM',
        constantPrincipal: 0,
        scheduledPayments: 120,
        remainingAtFirstRow: 1,
      } as LoanScheduleInput['methodTerms'],
    });
    const home = debt('home', { startingBalance: 400000, annualRate: 6, paymentAmount: 2600 });
    const rolled = run([interestOnly, home], { strategy: 'AVALANCHE', extraMonthly: 0 });
    const alone = run([interestOnly, home], { strategy: 'MINIMUM' });
    // Only the last month's interest (375) rolls on, not the 50,000.
    const saved = alone.totalInterest! - rolled.totalInterest!;
    expect(saved).toBeGreaterThan(0);
    expect(rolled.debtFreeDate! > '2035-01-01').toBe(true);
  });

  it('moves extra money on once an offset covers what is left', () => {
    const home = debt('home', {
      startingBalance: 500000,
      annualRate: 6,
      paymentAmount: 3200,
      offsetBalance: 480000,
    });
    const car = debt('car', { startingBalance: 60000, annualRate: 5.5, paymentAmount: 700 });
    const extra = { extraMonthly: 1500 };
    const highest = run([home, car], { ...extra, strategy: 'AVALANCHE' });
    const smallest = run([home, car], { ...extra, strategy: 'SNOWBALL' });
    expect(highest.totalInterest!).toBeLessThanOrEqual(smallest.totalInterest!);
    expect(byId(highest, 'car').payoffDate! < '2030-01-01').toBe(true);
  });

  it('sends extra to a debt that would only stall after a later rate rise', () => {
    const rising = debt('rising', {
      startingBalance: 20000,
      annualRate: 5,
      paymentAmount: 150,
      rateChanges: [{ effectiveDate: '2028-06-01', annualRate: 12 }],
    });
    const plan = run([rising], { strategy: 'AVALANCHE', extraMonthly: 1500 });
    expect(plan.debtFreeDate).not.toBeNull();
    expect(plan.debtFreeDate! < '2028-06-01').toBe(true);
  });

  it('rolls a fortnightly loan into a monthly one', () => {
    const fortnightly = debt('f', {
      startingBalance: 500,
      paymentAmount: 250,
      frequency: 'BIWEEKLY',
      firstPaymentDate: new Date(2026, 0, 29),
    });
    const monthly = debt('m', { startingBalance: 3000 });
    const plan = run([fortnightly, monthly], { extraMonthly: 0 });
    expect(byId(plan, 'f').payoffDate).toBe('2026-02-12');
    // 3000 at 100 a month is 30 months alone; 250 a fortnight joins it.
    expect(byId(plan, 'm').payoffDate! < '2026-09-01').toBe(true);
  });

  it('has no date or total for no debts', () => {
    expect(run([])).toMatchObject({ debts: [], debtFreeDate: null, totalInterest: null });
  });
});
