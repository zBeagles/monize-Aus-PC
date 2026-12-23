import { roundMoney, sumMoney } from "../common/round.util";
import { MarginalBand, OffsetSchedule, TaxYearRates } from "./au-tax-rates";
import {
  LedgerTaxFigures,
  TaxEstimateInputs,
  TaxEstimateLines,
} from "./tax-estimate.types";

/**
 * The arithmetic of docs/specs/tax-estimate.md section 5: pure functions over
 * one year's rates. Every step is rounded to cents.
 */
const CENTS = 2;
const money = (value: number): number => roundMoney(value, CENTS);
const add = (...values: number[]): number => sumMoney(values, CENTS);

function marginalTax(amount: number, bands: MarginalBand[]): number {
  return add(
    ...bands.map((band, index) => {
      const next = bands[index + 1];
      const top = next ? Math.min(amount, next.threshold) : amount;
      return top > band.threshold
        ? money((top - band.threshold) * band.rate)
        : 0;
    }),
  );
}

/** The year's non-refundable income offsets at this taxable income. */
export function lowIncomeOffsets(
  taxable: number,
  offsets: OffsetSchedule[],
): number {
  return add(
    ...offsets.map((offset) => {
      if (offset.nilAbove !== undefined && taxable > offset.nilAbove) return 0;
      const changes = offset.segments.map((segment) => {
        const top = Math.min(taxable, segment.to ?? taxable);
        return money(Math.max(0, top - segment.from) * segment.rate);
      });
      return Math.max(0, add(offset.base, ...changes));
    }),
  );
}

export function medicareLevy(taxable: number, rates: TaxYearRates): number {
  if (taxable <= rates.medicareLowerThreshold) return 0;
  return money(
    Math.min(
      taxable * rates.medicareLevyRate,
      (taxable - rates.medicareLowerThreshold) * rates.medicarePhaseInRate,
    ),
  );
}

export function medicareSurcharge(
  taxable: number,
  inputs: TaxEstimateInputs,
  rates: TaxYearRates,
): number {
  if (inputs.privateHospitalCover) return 0;
  const own = add(
    taxable,
    inputs.reportableFringeBenefits,
    ...(rates.surchargeCountsSuperAndLosses
      ? [inputs.reportableSuper, inputs.netInvestmentLoss]
      : []),
  );
  if (own <= rates.medicareLowerThreshold) return 0;
  const family = inputs.hasSpouse || inputs.dependentChildren > 0;
  const tested = inputs.hasSpouse ? add(own, inputs.spouseIncome) : own;
  const childStep =
    Math.max(0, inputs.dependentChildren - 1) * rates.surchargeChildStep;
  let rate = 0;
  for (const tier of rates.surchargeTiers) {
    const threshold = family ? tier.threshold * 2 + childStep : tier.threshold;
    if (tested > threshold) rate = tier.rate;
  }
  return money(add(taxable, inputs.reportableFringeBenefits) * rate);
}

export function studyLoanRepayment(
  taxable: number,
  inputs: TaxEstimateInputs,
  rates: TaxYearRates,
): number {
  const scheme = rates.studyLoan;
  if (!inputs.studyLoan || !scheme) return 0;
  const repaymentIncome = add(
    taxable,
    inputs.reportableFringeBenefits,
    inputs.reportableSuper,
    inputs.netInvestmentLoss,
  );
  const due =
    repaymentIncome > scheme.flat.threshold
      ? money(repaymentIncome * scheme.flat.rate)
      : marginalTax(repaymentIncome, scheme.bands);
  return inputs.studyLoanBalance === null
    ? due
    : Math.min(due, inputs.studyLoanBalance);
}

/**
 * The estimate for one person. `scale` multiplies the recorded category income,
 * deductions and withholding (1 for a finished or unprojected year).
 */
export function estimateTax(
  ledger: LedgerTaxFigures,
  inputs: TaxEstimateInputs,
  rates: TaxYearRates,
  scale: number,
): TaxEstimateLines {
  const categoryIncome = money(ledger.categoryIncome * scale);
  const recordedDeductions = money(ledger.recordedDeductions * scale);
  const income = add(
    categoryIncome,
    ledger.statementIncome,
    inputs.extraIncome,
    inputs.netCapitalGain,
  );
  // A typed figure is for the full year; blank counts every deduction.
  const workRelated =
    inputs.workRelatedDeductions ??
    add(recordedDeductions, inputs.extraDeductions);
  // Capped at labour income: statements and capital gains are not labour.
  const labourIncome = Math.max(0, add(categoryIncome, inputs.extraIncome));
  const standardDeductionTopUp = inputs.earnsWages
    ? Math.max(
        0,
        money(Math.min(rates.standardDeduction, labourIncome) - workRelated),
      )
    : 0;
  const taxableIncome = Math.max(
    0,
    Math.floor(
      add(
        income,
        -recordedDeductions,
        -inputs.extraDeductions,
        -standardDeductionTopUp,
      ),
    ),
  );

  const incomeTax = marginalTax(taxableIncome, rates.brackets);
  const offset = Math.min(
    incomeTax,
    lowIncomeOffsets(taxableIncome, rates.offsets),
  );
  const otherLevies = marginalTax(taxableIncome, rates.otherLevies);
  const levy = medicareLevy(taxableIncome, rates);
  const surcharge = medicareSurcharge(taxableIncome, inputs, rates);
  const beforeForeign = add(incomeTax, -offset, levy, surcharge, otherLevies);
  const foreignTaxOffset = Math.min(beforeForeign, ledger.foreignTaxOffset);
  const studyLoan = studyLoanRepayment(taxableIncome, inputs, rates);
  const totalTax = add(beforeForeign, -foreignTaxOffset, studyLoan);

  const taxWithheld = add(
    money(ledger.recordedWithheld * scale),
    inputs.extraTaxWithheld,
  );
  const frankingCredits = rates.frankingRefundable
    ? ledger.frankingCredits
    : Math.min(ledger.frankingCredits, add(totalTax, -studyLoan));
  const totalPaid = add(
    taxWithheld,
    ledger.tfnWithheld,
    inputs.paygInstalments,
    frankingCredits,
  );

  return {
    categoryIncome,
    statementIncome: ledger.statementIncome,
    otherIncome: inputs.extraIncome,
    netCapitalGain: inputs.netCapitalGain,
    income,
    recordedDeductions,
    otherDeductions: inputs.extraDeductions,
    standardDeductionTopUp,
    taxableIncome,
    incomeTax,
    lowIncomeOffset: offset,
    medicareLevy: levy,
    medicareSurcharge: surcharge,
    otherLevies,
    foreignTaxOffset,
    studyLoanRepayment: studyLoan,
    totalTax,
    taxWithheld,
    tfnWithheld: ledger.tfnWithheld,
    paygInstalments: inputs.paygInstalments,
    frankingCredits,
    totalPaid,
    balance: add(totalTax, -totalPaid),
  };
}
