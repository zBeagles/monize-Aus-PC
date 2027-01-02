import { roundMoney } from "../common/round.util";

/**
 * Calculate mortgage payment amount using standard amortization formula
 *
 * Formula: PMT = P * [r(1+r)^n] / [(1+r)^n - 1]
 *
 * @param principal - Loan amount
 * @param periodicRate - Interest rate per period as decimal
 * @param totalPayments - Total number of payments
 * @returns Payment amount
 */
export function calculatePaymentAmount(
  principal: number,
  periodicRate: number,
  totalPayments: number,
): number {
  // Handle 0% interest
  if (periodicRate === 0) {
    return roundMoney(principal / totalPayments);
  }

  const payment =
    (principal * (periodicRate * Math.pow(1 + periodicRate, totalPayments))) /
    (Math.pow(1 + periodicRate, totalPayments) - 1);

  return roundMoney(payment);
}
