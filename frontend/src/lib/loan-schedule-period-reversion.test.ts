import { describe, it, expect } from "vitest";
import { generateLoanSchedule } from "./loan-schedule";
import { methodScheduleTerms } from "./mortgage-installment";

const START = new Date(2024, 0, 1);

describe("period reversion (docs/specs/loan-period-reversion.md)", () => {
  it("ends the repayments at a fixed period with the debt still owed", () => {
    const result = generateLoanSchedule({
      startingBalance: 300000,
      annualRate: 5.5,
      paymentAmount: 1703.37,
      frequency: "MONTHLY",
      firstPaymentDate: START,
      repaymentsStopDate: "2027-01-01",
    });
    expect(result.numPayments).toBe(36);
    expect(result.stoppedBalance).toBeCloseTo(287179.33, 1);
    expect(result.paidOff).toBe(false);
    expect(result.payoffDate).toBeNull();
  });

  it("repays principal and interest after the interest-only period", () => {
    const terms = methodScheduleTerms(
      "INTEREST_ONLY",
      {
        originalPrincipal: 300000,
        amortizationMonths: 360,
        paymentStartDate: "2024-01-01",
        paymentFrequency: "MONTHLY",
        interestOnlyMonths: 60,
      },
      "2024-01-01",
    )!.terms!;
    const input = {
      startingBalance: 300000,
      annualRate: 6,
      paymentAmount: 0,
      frequency: "MONTHLY" as const,
      mortgageType: "INTEREST_ONLY" as const,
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
      rateChanges: [{ effectiveDate: "2030-01-01", annualRate: 7 }],
      overpayments: { lumpSums: [{ date: "2029-06-01", amount: 50000 }] },
    });
    expect(extra.rows[66].payment).toBeLessThan(1932.9);
    expect(extra.rows[72].payment).toBeGreaterThan(extra.rows[71].payment);
    expect(extra.paidOff).toBe(true);
  });
});
