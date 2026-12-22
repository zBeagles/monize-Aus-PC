import { describe, it, expect } from 'vitest';
import { accrualOf, periodInterest } from '@/lib/loan-interest';
import { generateLoanSchedule } from '@/lib/loan-schedule';

describe('loan-interest (docs/specs/loan-daily-interest.md)', () => {
  it('reads the account setting, treating a row without one as monthly', () => {
    expect(accrualOf({ interestAccrual: 'DAILY' })).toBe('DAILY');
    expect(accrualOf({ interestAccrual: 'MONTHLY' })).toBe('MONTHLY');
    expect(accrualOf({})).toBe('MONTHLY');
  });

  it('charges annual rate / 365 on the balance less offset for the days between rows', () => {
    const base = {
      balance: 200000,
      offsetBalance: 50000,
      periodicRate: 0.005,
      annualRate: 6,
      accrual: 'DAILY' as const,
      rowDate: '2026-02-01',
    };
    // 150,000 * 6% * 31 / 365
    expect(
      periodInterest({ ...base, previousDate: '2026-01-01' }),
    ).toBeCloseTo(764.3836, 4);
    // The first row has no previous date: the periodic rate stands.
    expect(periodInterest({ ...base, previousDate: null })).toBeCloseTo(750, 6);
    expect(
      periodInterest({ ...base, accrual: 'MONTHLY', previousDate: '2026-01-01' }),
    ).toBeCloseTo(750, 6);
  });

  it('charges a daily schedule row for the days since the previous row', () => {
    const schedule = generateLoanSchedule({
      startingBalance: 100000,
      annualRate: 6,
      paymentAmount: 1000,
      frequency: 'MONTHLY',
      firstPaymentDate: new Date(2026, 0, 31),
      interestAccrual: 'DAILY',
      maxPayments: 2,
    });
    const [first, second] = schedule.rows;
    // Row 1 has no previous date: the monthly figure. Row 2 spans 31 Jan to 28 Feb.
    expect(first.interest).toBeCloseTo(500, 2);
    expect(second.interest).toBeCloseTo(((100000 - 500) * 0.06 * 28) / 365, 2);
  });
});
