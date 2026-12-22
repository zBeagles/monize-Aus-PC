import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsService } from "@/accounts/accounts.service";
import { AccountsModule } from "@/accounts/accounts.module";
import { BuiltInReportsModule } from "@/built-in-reports/built-in-reports.module";
import { SpendingReportsService } from "@/built-in-reports/spending-reports.service";
import { IncomeReportsService } from "@/built-in-reports/income-reports.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { withUserContext } from "@/common/db/with-context";
import { sumMoney } from "@/common/round.util";
import {
  createIntegrationModule,
  cleanTables,
} from "../helpers/integration-setup";
import {
  enterTransaction,
  loadLedger,
  readFixture,
  type LedgerFile,
  type LoadedLedger,
} from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 1 (banking): the figures the app shows for a fixed
 * household, against an answer sheet worked by hand
 * (backend/test/fixtures/golden-ledger/DERIVATIONS.md,
 * docs/future-plans/golden-ledger-regression.md). The expected figures are
 * never copied from this suite's own output: a mismatch names the account or
 * category, the expected figure and the app's.
 */

interface Expected {
  accountBalances: Record<string, number>;
  netWorth: number;
  spendingByCategory: Record<string, Record<string, number>>;
  incomeVsExpenses: Record<
    string,
    { income: number; expenses: number; net: number }
  >;
  scenarios: {
    name: string;
    expect: {
      accountBalances: Record<string, number>;
      netWorth: number;
      spendingByCategory: Record<string, Record<string, number>>;
    };
  }[];
}

const WINDOWS: Record<string, [string | undefined, string]> = {
  allDates: [undefined, "2027-06-30"],
  "FY2025-26": ["2025-07-01", "2026-06-30"],
  "FY2026-27": ["2026-07-01", "2027-06-30"],
};

describe("golden ledger, slice 1: banking (integration)", () => {
  jest.setTimeout(120000);

  const ledger = readFixture<LedgerFile>("ledger.json");
  const expected = readFixture<Expected>("expected.json");

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let loaded: LoadedLedger;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      BuiltInReportsModule,
      TransactionsModule,
    ]);
    db = module.get(DataSource);
    transactions = module.get(TransactionsService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "transaction_splits",
      "transactions",
      "accounts",
      "categories",
      "monthly_account_balances",
      "users",
    ]);
    loaded = await loadLedger(db, transactions, ledger);
  });

  const balances = () =>
    withUserContext(loaded.userId, async () => {
      const accounts = module.get(AccountsService);
      const out: Record<string, number> = {};
      for (const [key, id] of loaded.accountIds) {
        out[key] = Number(
          (await accounts.findOne(loaded.userId, id)).currentBalance,
        );
      }
      return out;
    });

  const spending = (window: string) =>
    withUserContext(loaded.userId, async () => {
      const [from, to] = WINDOWS[window];
      const report = await module
        .get(SpendingReportsService)
        .getSpendingByCategory(loaded.userId, from, to);
      const byName = new Map(report.data.map((r) => [r.categoryName, r.total]));
      const out: Record<string, number> = {};
      for (const c of ledger.categories ?? []) {
        const total = byName.get(c.name);
        if (total !== undefined) out[c.key] = Number(total);
      }
      return out;
    });

  const expectSpending = async (
    window: string,
    want: Record<string, number>,
  ) => {
    const got = await spending(window);
    for (const [key, amount] of Object.entries(want)) {
      expect({ window, category: key, got: got[key] ?? 0 }).toEqual({
        window,
        category: key,
        got: amount,
      });
    }
  };

  it("every account shows the balance on the answer sheet", async () => {
    expect(await balances()).toEqual(expected.accountBalances);
  });

  it("net worth is the sum of the account balances", async () => {
    const got = await balances();
    expect(sumMoney(Object.values(got), 2)).toBe(expected.netWorth);
  });

  it.each(Object.keys(expected.spendingByCategory))(
    "spending by category, %s",
    async (window) => {
      await expectSpending(window, expected.spendingByCategory[window]);
    },
  );

  it.each(Object.keys(expected.incomeVsExpenses))(
    "income vs expenses, %s",
    async (window) => {
      const [from, to] = WINDOWS[window];
      const report = await withUserContext(loaded.userId, () =>
        module
          .get(IncomeReportsService)
          .getIncomeVsExpenses(loaded.userId, from!, to),
      );
      const want = expected.incomeVsExpenses[window];
      const got = {
        income: sumMoney(
          report.data.map((r) => Number(r.income)),
          2,
        ),
        expenses: sumMoney(
          report.data.map((r) => Number(r.expenses)),
          2,
        ),
      };
      expect({ window, ...got }).toEqual({
        window,
        income: want.income,
        expenses: want.expenses,
      });
    },
  );

  describe("entering a value", () => {
    it("a 250.00 Groceries purchase moves the dependent figures", async () => {
      const scenario = expected.scenarios[0];
      await enterTransaction(
        db,
        transactions,
        loaded,
        {
          key: "s1",
          date: "2026-07-10",
          account: "everyday",
          amount: -250,
          category: "groceries",
          status: "CLEARED",
        },
        "AUD",
      );
      const got = await balances();
      for (const [key, amount] of Object.entries(
        scenario.expect.accountBalances,
      )) {
        expect({ account: key, got: got[key] }).toEqual({
          account: key,
          got: amount,
        });
      }
      expect(sumMoney(Object.values(got), 2)).toBe(scenario.expect.netWorth);
      for (const [window, want] of Object.entries(
        scenario.expect.spendingByCategory,
      )) {
        await expectSpending(window, want);
      }
    });

    it("voiding the 80.00 card dining row puts the card at zero", async () => {
      const scenario = expected.scenarios[1];
      await withUserContext(loaded.userId, () =>
        transactions.update(loaded.userId, loaded.transactionIds.get("t4")!, {
          status: "VOID",
        } as never),
      );
      const got = await balances();
      expect(got.card).toBe(scenario.expect.accountBalances.card);
      expect(sumMoney(Object.values(got), 2)).toBe(scenario.expect.netWorth);
      await expectSpending(
        "allDates",
        scenario.expect.spendingByCategory.allDates,
      );
    });
  });
});
