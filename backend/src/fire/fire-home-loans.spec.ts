import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import { LoanRateChange } from "../loan-rate-changes/entities/loan-rate-change.entity";
import { AccountType } from "../accounts/entities/account.entity";
import { resolveHomeLoans } from "./fire-home-loans";
import { createFireModel } from "./fire-model";
import { openingState } from "./fire-year-flows";
import { defaultFireInputs } from "./fire-defaults";
import { FireHomeLoan } from "./fire-types";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);
jest.mock("../accounts/dated-offset-balance.util", () => ({
  datedOffsetBalance: jest.fn(async () => 1000),
}));

const loanRow = (balance: number, inDefault: number | null = balance) => ({
  id: "loan",
  name: "Home",
  currency: "AUD",
  balance,
  balanceInDefaultCurrency: inDefault,
});
const loanAccount = (changes: object = {}) => ({
  id: "loan",
  accountType: AccountType.MORTGAGE,
  interestRate: 6,
  paymentAmount: 3000,
  paymentFrequency: "MONTHLY",
  ...changes,
});

function resolve(
  row: ReturnType<typeof loanRow>,
  account: object,
  rates: object[] = [],
) {
  const { dataSource } = createScopedDbMocks([
    [LoanRateChange, { find: jest.fn().mockResolvedValue(rates) }],
  ]);
  const accounts = {
    getLlmAccounts: jest
      .fn()
      .mockResolvedValue({ defaultCurrency: "AUD", accounts: [row] }),
    findByIds: jest.fn().mockResolvedValue([account]),
  };
  return resolveHomeLoans(dataSource as never, accounts as never, "user-1", [
    "loan",
  ]);
}

describe("resolveHomeLoans", () => {
  it("reads what is owed, the repayment and the offset", async () => {
    await expect(resolve(loanRow(-400000), loanAccount())).resolves.toEqual([
      {
        id: "loan",
        name: "Home",
        balance: 400000,
        interestRate: 0.06,
        offsetBalance: 1000,
        repayment: 3000,
        periodsPerYear: 12,
        offsetInPlan: [],
      },
    ]);
  });

  it("takes the rate now in force over the account's", async () => {
    const [loan] = await resolve(loanRow(-400000), loanAccount(), [
      { effectiveDate: "2020-01-01", annualRate: 5 },
      { effectiveDate: "2999-01-01", annualRate: 9 },
    ]);
    expect(loan.interestRate).toBe(0.05);
  });

  it("repays what a later rate change states, plus the standing extra", async () => {
    const [loan] = await resolve(
      loanRow(-400000),
      loanAccount({ extraPaymentAmount: 200 }),
      [
        {
          effectiveDate: "2020-01-01",
          annualRate: 7,
          newPaymentAmount: 3500,
          source: "manual",
        },
      ],
    );
    expect(loan.repayment).toBe(3700);
  });

  it("reports the offset money each person brought into the plan", async () => {
    const { dataSource } = createScopedDbMocks([
      [LoanRateChange, { find: jest.fn().mockResolvedValue([]) }],
    ]);
    const cash = (id: string, value: number) => ({
      ...loanRow(value),
      id,
    });
    const accounts = {
      getLlmAccounts: jest.fn().mockResolvedValue({
        defaultCurrency: "AUD",
        accounts: [loanRow(-400000), cash("offset", 900), cash("other", 500)],
      }),
      findByIds: jest
        .fn()
        .mockResolvedValue([
          loanAccount(),
          { id: "offset", offsetLoanAccountId: "loan" },
          { id: "other", offsetLoanAccountId: null },
        ]),
    };
    const [loan] = await resolveHomeLoans(
      dataSource as never,
      accounts as never,
      "user-1",
      ["loan"],
      [["other"], ["offset"]],
    );
    expect(loan.offsetInPlan).toEqual([0, 900]);
  });

  it("refuses an interest-only mortgage", async () => {
    await expect(
      resolve(loanRow(-1000), loanAccount({ mortgageType: "INTEREST_ONLY" })),
    ).rejects.toThrow(/does not model/);
  });

  it("converts a foreign loan at its balance's rate", async () => {
    const [loan] = await resolve(loanRow(-1000, -1500), loanAccount());
    expect(loan).toMatchObject({
      balance: 1500,
      repayment: 4500,
      offsetBalance: 1500,
    });
  });

  it("adds nothing for a loan paid off, even one with no repayment", async () => {
    await expect(
      resolve(loanRow(0), loanAccount({ paymentAmount: null })),
    ).resolves.toEqual([]);
  });

  it.each([
    ["rate", { interestRate: null }],
    ["repayment", { paymentAmount: null }],
    ["frequency", { paymentFrequency: null }],
  ])("refuses a loan still owing with no %s", async (_what, missing) => {
    await expect(resolve(loanRow(-1000), loanAccount(missing))).rejects.toThrow(
      /Home needs/,
    );
  });

  it("refuses an account that is not a loan, or has no exchange rate", async () => {
    await expect(
      resolve(
        loanRow(-1000),
        loanAccount({ accountType: AccountType.SAVINGS }),
      ),
    ).rejects.toThrow(/no longer a loan/);
    await expect(resolve(loanRow(-1000, null), loanAccount())).rejects.toThrow(
      /no exchange rate/,
    );
  });
});

describe("repaying a Monize loan", () => {
  const repayments = (changes: Partial<FireHomeLoan>) => {
    const model = createFireModel(
      {
        ...defaultFireInputs(),
        inflationRate: 0,
        homeLoans: [
          {
            id: "loan",
            name: "Home",
            balance: 2500,
            interestRate: 0,
            offsetBalance: 0,
            repayment: 100,
            periodsPerYear: 12,
            ...changes,
          },
        ],
      },
      2026,
    );
    return [2026, 2027, 2028, 2029].map((year) => model.mortgageFor(year));
  };

  it("makes each instalment until nothing is owing", () => {
    expect(repayments({})).toEqual([1200, 1200, 100, 0]);
  });

  it("charges interest between instalments, but not on what is offset", () => {
    // 1% a month on 1,000: interest of 10, 5.10 then 0.151.
    const paid = { balance: 1000, interestRate: 0.12, repayment: 500 };
    expect(repayments(paid)[0]).toBeCloseTo(1015.251, 3);
    expect(repayments({ ...paid, offsetBalance: 1000 })[0]).toBe(1000);
  });
});

describe("offset money held in the plan", () => {
  const growth = (offsetInPlan: number[], balance = 400000) => {
    const model = createFireModel(
      {
        ...defaultFireInputs(),
        inflationRate: 0,
        homeLoans: [
          {
            id: "loan",
            name: "Home",
            balance,
            interestRate: 0,
            offsetBalance: 50000,
            offsetInPlan,
            repayment: 1,
            periodsPerYear: 12,
          },
        ],
      },
      2026,
    );
    const state = openingState(model.inputs);
    state.nonSuper = [200000];
    const flows = model.step(state, 2026, null, { growth: 0.1 });
    return flows.investmentGrowth - flows.people[0].invested * 0.05;
  };

  it("earns nothing on the part offsetting the loan", () => {
    expect(growth([])).toBeCloseTo(20000, 2);
    expect(growth([50000])).toBeCloseTo(15000, 2);
  });

  it("shares it between people, adds loans up and ends once paid off", () => {
    const loan = (id: string, offsetInPlan: number[]) => ({
      id,
      name: id,
      balance: 1000,
      interestRate: 0,
      offsetBalance: 400,
      offsetInPlan,
      repayment: 50,
      periodsPerYear: 12,
    });
    const earned = (year: number, inflationRate = 0) => {
      const model = createFireModel(
        {
          ...defaultFireInputs(),
          inflationRate,
          homeLoans: [loan("a", [100, 300]), loan("b", [400, 0])],
        },
        2026,
      );
      const state = openingState(model.inputs);
      state.nonSuper = [1000, 0];
      const person = model.step(state, year, null, { growth: 0.1 }).people[0];
      return person.investmentGrowth - person.invested * 0.05;
    };
    // 100 of loan a and all 400 of loan b are the first person's.
    expect(earned(2026)).toBeCloseTo(50, 2);
    // Owing 400 each as 2027 opens, still all offset; paid off by 2028.
    expect(earned(2027)).toBeCloseTo(50, 2);
    expect(earned(2028)).toBeCloseTo(100, 2);
    // With inflation none of it is freed while what is owed, in today's
    // dollars, still covers it: 400 / 1.03 a loan, so 485.44 tied up.
    expect(earned(2027, 0.03)).toBeCloseTo(
      (1000 - (500 * (400 / 1.03)) / 400) / 10,
      2,
    );
  });

  it("ties up no more than is owing", () => {
    expect(growth([50000], 10000)).toBeCloseTo(19000, 2);
  });
});
