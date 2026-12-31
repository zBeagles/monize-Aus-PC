import { LOAN_PERIODS_PER_YEAR } from "../accounts/payment-frequency.util";
import { MONEY_SCALE, roundMoney } from "../common/round.util";
import { BudgetCategory } from "./entities/budget-category.entity";
import { Budget, BudgetType } from "./entities/budget.entity";

/** What a line's plan for a month needs to know about its budget. */
export type BudgetPlanBasis = Pick<Budget, "incomeLinked" | "budgetType"> & {
  config?: Pick<NonNullable<Budget["config"]>, "payFrequency"> | null;
};

/**
 * One month's share of an amount planned per budget period: a monthly budget
 * plans it every month, a quarterly budget a third of it, an annual budget a
 * twelfth of it, a pay-period budget
 * its pay periods in a year over twelve (`config.payFrequency`, monthly when
 * unset). Every budget period is a calendar month, so this is the one place a
 * budget's type reaches a figure (INV-BUDGET-007).
 */
export function monthShareOfBudgetAmount(
  budget: Pick<BudgetPlanBasis, "budgetType" | "config">,
  amount: number,
): number {
  switch (budget.budgetType) {
    case BudgetType.QUARTERLY:
      return roundMoney(amount / 3, MONEY_SCALE);
    case BudgetType.ANNUAL:
      return roundMoney(amount / 12, MONEY_SCALE);
    case BudgetType.PAY_PERIOD:
      return roundMoney(
        (amount *
          LOAN_PERIODS_PER_YEAR[budget.config?.payFrequency ?? "MONTHLY"]) /
          12,
        MONEY_SCALE,
      );
    default:
      return amount;
  }
}

/**
 * A line's plan for one month: its amount's month share, except an
 * income-linked budget's expense line, whose `amount` is a percentage.
 */
export function linePlanForMonth(
  budget: BudgetPlanBasis,
  line: Pick<BudgetCategory, "amount" | "isIncome">,
): number {
  return budget.incomeLinked && !line.isIncome
    ? Number(line.amount)
    : monthShareOfBudgetAmount(budget, Number(line.amount));
}
