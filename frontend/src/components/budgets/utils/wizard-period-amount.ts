import { roundMoney } from '@/lib/format';
import type { ApplyBudgetCategoryData, BudgetType } from '@/types/budget';

/** Months in a period, for the types longer than a month. */
const MONTHS_PER_PERIOD: Partial<Record<BudgetType, number>> = {
  QUARTERLY: 3,
  ANNUAL: 12,
};

/**
 * The wizard's figures are monthly (the analysis suggests a month's amount),
 * while a budget line's `amount` is per budget period: the server plans a
 * month's share of it (`monthShareOfBudgetAmount`). A
 * quarterly budget therefore saves three months of each money amount and an
 * annual budget twelve. The
 * wizard sets no pay frequency, so a pay-period budget is one period a month
 * and saves the amount as it is. An income-linked budget's expense line is a
 * percentage of income and is never scaled.
 */
export function monthlyToPeriodAmount(amount: number, budgetType: BudgetType): number {
  const months = MONTHS_PER_PERIOD[budgetType];
  return months ? roundMoney(amount * months) : amount;
}

/** A wizard line as the request sends it, its money amount per budget period. */
export function wizardLineForBudgetType(
  line: ApplyBudgetCategoryData,
  budgetType: BudgetType,
  incomeLinked: boolean,
): ApplyBudgetCategoryData {
  if (incomeLinked && !line.isIncome) return line;
  const amount = monthlyToPeriodAmount(line.amount, budgetType);
  return amount === line.amount ? line : { ...line, amount };
}
