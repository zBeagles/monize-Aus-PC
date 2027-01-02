import {
  calendarPaymentNumber,
  inInterestOnlyPeriod,
  interestOnlyPeriodInterest,
  nonAnnuityInstallment,
  scheduledPaymentDate,
  type MortgageMethodTerms,
} from "@/accounts/mortgage-installment.util";
import {
  calculateMortgagePayment,
  calculateMortgagePaymentSplit,
  getPeriodicRate,
} from "@/accounts/mortgage-amortization.util";
import { mortgageTermEndDate } from "@/accounts/payment-frequency.util";
import { roundMoney } from "@/common/round.util";
import { readFixture } from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 2b (INV-LOAN-006, INV-LOAN-007; spec
 * `docs/specs/loan-period-reversion.md`): an Interest Only mortgage's
 * interest-only period and a fixed-rate period, against the answer sheet
 * worked by hand in DERIVATIONS.md. Pure functions, so no database is needed.
 */
interface Payment {
  n: number;
  date: string;
  days: number;
  interest: number;
  principal: number;
}
interface Expected {
  interestOnly: {
    principal: number;
    annualRatePercent: number;
    amortizationMonths: number;
    interestOnlyMonths: number;
    paymentFrequency: string;
    firstPaymentDate: string;
    payments: Payment[];
    afterPeriod: {
      n: number;
      date: string;
      remainingPayments: number;
      annuity: number;
      monthlyInterest: number;
      principal: number;
      dayCountInterest: number;
      total: number;
    };
  };
  fixed: {
    principal: number;
    annualRatePercent: number;
    amortizationMonths: number;
    termMonths: number;
    paymentFrequency: string;
    firstPaymentDate: string;
    payment: number;
    termEndDate: string;
    lastPaymentInPeriod: { n: number; date: string };
    firstPaymentAfterPeriod: { n: number; date: string };
    balanceAfterPeriod: number;
    previewToleranceCents: number;
  };
}

describe("golden ledger, slice 2b: loan periods", () => {
  const expected = readFixture<Expected>("expected-loan-periods.json");
  const io = expected.interestOnly;
  const fx = expected.fixed;

  const ioTerms: MortgageMethodTerms = {
    originalPrincipal: io.principal,
    openingBalance: -io.principal,
    amortizationMonths: io.amortizationMonths,
    paymentStartDate: io.firstPaymentDate,
    paymentFrequency: io.paymentFrequency,
    interestOnlyMonths: io.interestOnlyMonths,
  };
  const ioRate = getPeriodicRate(io.annualRatePercent, 12);

  describe("interest-only period", () => {
    it.each(io.payments)(
      "payment $n on $date charges $days days of interest and no principal",
      (p) => {
        expect(scheduledPaymentDate(ioTerms, p.n)).toBe(p.date);
        expect(inInterestOnlyPeriod(ioTerms, p.date)).toBe(true);
        const installment = nonAnnuityInstallment(
          "INTEREST_ONLY",
          ioTerms,
          p.date,
          io.principal,
          ioRate,
        );
        expect(installment?.principal).toBe(p.principal);
        expect(roundMoney(installment!.interest, 2)).toBe(p.interest);
      },
    );

    it("starts paying principal and interest on the first payment after the period", () => {
      const a = io.afterPeriod;
      expect(scheduledPaymentDate(ioTerms, a.n)).toBe(a.date);
      expect(calendarPaymentNumber(ioTerms, a.date)).toBe(a.n);
      expect(inInterestOnlyPeriod(ioTerms, a.date)).toBe(false);
      const installment = nonAnnuityInstallment(
        "INTEREST_ONLY",
        ioTerms,
        a.date,
        io.principal,
        ioRate,
      );
      expect(roundMoney(installment!.principal, 2)).toBe(a.principal);
      expect(roundMoney(installment!.interest, 2)).toBe(a.monthlyInterest);
      const dayCount = roundMoney(
        interestOnlyPeriodInterest(io.principal, 6, "MONTHLY", a.date),
        2,
      );
      expect(dayCount).toBe(a.dayCountInterest);
      expect(roundMoney(a.principal + dayCount, 2)).toBe(a.total);
    });
  });

  describe("fixed-rate period", () => {
    const fixedTerms: MortgageMethodTerms = {
      originalPrincipal: fx.principal,
      openingBalance: -fx.principal,
      amortizationMonths: fx.amortizationMonths,
      paymentStartDate: fx.firstPaymentDate,
      paymentFrequency: fx.paymentFrequency,
    };

    it("prices the regular repayment", () => {
      const payment = calculateMortgagePayment({
        principal: fx.principal,
        annualRate: fx.annualRatePercent,
        amortizationMonths: fx.amortizationMonths,
        paymentFrequency: "MONTHLY",
        mortgageType: "ANNUITY",
        startDate: new Date(fx.firstPaymentDate),
      });
      // The app keeps three decimals (1703.367) and the posting rounds to the cent.
      expect(roundMoney(payment, 2)).toBe(fx.payment);
    });

    it("ends the period after the payment that falls before its end date", () => {
      expect(mortgageTermEndDate(fx.firstPaymentDate, fx.termMonths)).toBe(
        fx.termEndDate,
      );
      expect(scheduledPaymentDate(fixedTerms, fx.lastPaymentInPeriod.n)).toBe(
        fx.lastPaymentInPeriod.date,
      );
      expect(fx.lastPaymentInPeriod.date < fx.termEndDate).toBe(true);
      expect(
        scheduledPaymentDate(fixedTerms, fx.firstPaymentAfterPeriod.n),
      ).toBe(fx.firstPaymentAfterPeriod.date);
      expect(fx.firstPaymentAfterPeriod.date >= fx.termEndDate).toBe(true);
    });

    it("leaves the balance owed after the last payment in the period", () => {
      let balance = fx.principal;
      for (let n = 1; n <= fx.lastPaymentInPeriod.n; n++) {
        const split = calculateMortgagePaymentSplit(
          balance,
          fx.annualRatePercent,
          fx.payment,
          12,
          "ANNUITY",
        );
        balance = roundMoney(balance - split.principal, 2);
      }
      // The preview helper carries four decimals in each month's interest, a
      // bank statement rounds each month to the cent; the sheet is the
      // statement's figure, so the two may differ by the tolerance.
      expect(Math.abs(balance - fx.balanceAfterPeriod)).toBeLessThanOrEqual(
        fx.previewToleranceCents / 100 + 1e-9,
      );
    });
  });
});
