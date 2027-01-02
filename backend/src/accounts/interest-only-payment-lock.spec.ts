import { EntityManager } from "typeorm";
import { assertInterestOnlyRepaymentUnchanged } from "./interest-only-payment-lock";
import { Account } from "./entities/account.entity";

const loan = {
  id: "loan-1",
  accountType: "MORTGAGE",
  mortgageType: "INTEREST_ONLY",
  paymentStartDate: "2025-01-01",
  paymentFrequency: "MONTHLY",
  amortizationMonths: 360,
  interestCategoryId: "cat-interest",
};

const lines = (interest: number, extra: number, fee: number) => [
  { transferAccountId: "loan-1", amount: 0, memo: "Principal" },
  { categoryId: "cat-interest", amount: -interest, memo: "Interest" },
  { transferAccountId: "loan-1", amount: -extra, memo: "Extra Principal" },
  { categoryId: "cat-fee", amount: -fee, memo: "Fee" },
];

const scheduled = {
  id: "st-1",
  amount: -1659.0,
  nextDueDate: "2025-02-01",
  currencyCode: "AUD",
  splits: lines(1528.7671, 100, 30),
};

function manager(account: Partial<Account>): EntityManager {
  return {
    getRepository: () => ({
      findOne: async () => account,
      find: async () => [
        { categoryId: "cat-fee", calculation: "FIXED", value: 30 },
      ],
    }),
  } as unknown as EntityManager;
}

const attempt = (
  requested: Parameters<typeof assertInterestOnlyRepaymentUnchanged>[3],
  account: object = loan,
) =>
  assertInterestOnlyRepaymentUnchanged(
    manager(account as Partial<Account>),
    "user-1",
    scheduled,
    requested,
  );

describe("assertInterestOnlyRepaymentUnchanged", () => {
  it.each([
    ["the extra principal line", lines(1528.77, 250, 30), -1808.77],
    ["the fee line", lines(1528.77, 100, 45), -1673.77],
    ["nothing, resent at cents", lines(1528.77, 100, 30), -1658.77],
  ])("accepts an edit of %s", async (_case, splits, amount) => {
    await expect(attempt({ amount, splits })).resolves.toBeUndefined();
  });

  it.each([
    ["the interest line", { amount: -1730, splits: lines(1600, 100, 30) }],
    ["the total alone", { amount: -1700 }],
  ])("refuses a change to %s", async (_case, requested) => {
    await expect(attempt(requested)).rejects.toThrow("cannot be typed in");
  });

  it.each([
    ["a method term is missing", { ...loan, amortizationMonths: null }],
    ["no first payment date", { ...loan, paymentStartDate: null }],
    ["the period has ended", { ...loan, interestOnlyMonths: 1 }],
  ])("does not lock when %s", async (_case, account) => {
    await expect(attempt({ amount: -1700 }, account)).resolves.toBeUndefined();
  });
});
