import { monthShareOfBudgetAmount } from "./budget-month-share.util";
import { BudgetType } from "./entities/budget.entity";

describe("monthShareOfBudgetAmount", () => {
  it.each([
    [BudgetType.MONTHLY, 1200],
    [BudgetType.QUARTERLY, 400],
    [BudgetType.ANNUAL, 100],
  ])("plans a %s budget's month", (budgetType, expected) => {
    expect(monthShareOfBudgetAmount({ budgetType }, 1200)).toBe(expected);
  });

  it("rounds a quarter's third to money precision", () => {
    expect(
      monthShareOfBudgetAmount({ budgetType: BudgetType.QUARTERLY }, 100),
    ).toBe(33.33333333);
  });
});
