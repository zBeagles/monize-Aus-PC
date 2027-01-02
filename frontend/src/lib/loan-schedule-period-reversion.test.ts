import { describe, it, expect } from 'vitest';
import { generateLoanSchedule } from './loan-schedule';
import { methodScheduleTerms } from './mortgage-installment';
import { buildLoanProjectionInput } from './loan-history';
import type { LoanHistoryResult } from './loan-history';
import type { Account } from '@/types/account';
import { planDebtPayoff } from './debt-payoff-plan';

const START = new Date(2024, 0, 1);

describe('period reversion (docs/specs/loan-period-reversion.md)', () => {
  it('ends the repayments at a fixed period with the debt still owed', () => {
    const result = generateLoanSchedule({
      startingBalance: 300000,
      annualRate: 5.5,
      paymentAmount: 1703.37,
      frequency: 'MONTHLY',
      firstPaymentDate: START,
      repaymentsStopDate: '2027-01-01',
    });
    expect(result.numPayments).toBe(36);
    expect(result.stoppedBalance).toBeCloseTo(287179.33, 1);
    expect(result.paidOff).toBe(false);
    expect(result.payoffDate).toBeNull();
  });

  it('repays principal and interest after the interest-only period', () => {
    const terms = methodScheduleTerms(
      'INTEREST_ONLY',
      {
        originalPrincipal: 300000,
        amortizationMonths: 360,
        paymentStartDate: '2024-01-01',
        paymentFrequency: 'MONTHLY',
        interestOnlyMonths: 60,
      },
      '2024-01-01',
    )!.terms!;
    const input = {
      startingBalance: 300000,
      annualRate: 6,
      paymentAmount: 0,
      frequency: 'MONTHLY' as const,
      mortgageType: 'INTEREST_ONLY' as const,
      methodTerms: terms,
      firstPaymentDate: START,
    };
    const result = generateLoanSchedule(input);
    expect(result.rows[59].payment).toBe(1500);
    expect(result.rows[60].payment).toBe(1932.9);
    expect(result.paidOff).toBe(true);
    expect(result.numPayments).toBe(360);

    const extra = generateLoanSchedule({
      ...input,
      rateChanges: [{ effectiveDate: '2030-01-01', annualRate: 7 }],
      overpayments: { lumpSums: [{ date: '2029-06-01', amount: 50000 }] },
    });
    expect(extra.rows[66].payment).toBeLessThan(1932.9);
    expect(extra.rows[72].payment).toBeGreaterThan(extra.rows[71].payment);
    expect(extra.paidOff).toBe(true);
  });
});

describe('a fixed period that also does not cover the interest', () => {
  it('keeps coveredInterest false', () => {
    const result = generateLoanSchedule({
      startingBalance: 300000,
      annualRate: 12,
      paymentAmount: 100,
      frequency: 'MONTHLY',
      firstPaymentDate: START,
      repaymentsStopDate: '2027-01-01',
    });
    expect(result.coveredInterest).toBe(false);
  });
});

describe('buildLoanProjectionInput and the schedule end date', () => {
  const account = {
    accountType: 'MORTGAGE',
    mortgageType: 'ANNUITY',
    openingBalance: -300000,
    currentBalance: -300000,
    interestRate: 5.5,
    paymentAmount: 1703.37,
    paymentFrequency: 'MONTHLY',
    paymentStartDate: '2027-01-01',
    termEndDate: '2030-01-01',
    amortizationMonths: 360,
  } as unknown as Account;
  const history = {
    events: [],
    currentBalance: 300000,
    cumulativePrincipal: 0,
    cumulativeInterest: 0,
  } as unknown as LoanHistoryResult;
  const build = (scheduleEndDate?: string) =>
    buildLoanProjectionInput(
      account,
      history,
      [],
      { nextDueDate: null, debt: null, scheduleEndDate },
      '2027-01-02',
    )?.repaymentsStopDate;

  it('stops only where the schedule really ends inside the period', () => {
    expect(build('2029-12-31')).toBe('2030-01-01');
    expect(build(undefined)).toBeUndefined();
    expect(build('2056-12-01')).toBeUndefined();
  });
});

describe('the debt payoff plan and a fixed period', () => {
  it('states that repayments stop and what is still owed', () => {
    const plan = planDebtPayoff(
      [
        {
          id: 'a',
          input: {
            startingBalance: 300000,
            annualRate: 5.5,
            paymentAmount: 1703.37,
            frequency: 'MONTHLY',
            firstPaymentDate: START,
            repaymentsStopDate: '2027-01-01',
          },
        },
      ],
      { strategy: 'MINIMUM', extraMonthly: 0, todayYmd: '2024-01-01', decimals: 2 },
    );
    expect(plan.debts[0].payoffDate).toBeNull();
    expect(plan.debts[0].repaymentsStop?.date).toBe('2027-01-01');
    expect(plan.debts[0].repaymentsStop?.balance).toBeCloseTo(287179.33, 1);
  });
});
