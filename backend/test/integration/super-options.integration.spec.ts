import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { Account } from "@/accounts/entities/account.entity";
import { withUserContext } from "@/common/db/with-context";
import { PortfolioService } from "@/securities/portfolio.service";
import { SecuritiesModule } from "@/securities/securities.module";
import { SuperOptionService } from "@/superannuation/super-option.service";
import { SuperTransactionService } from "@/superannuation/super-transaction.service";
import { SuperannuationModule } from "@/superannuation/superannuation.module";
import { SuperannuationService } from "@/superannuation/superannuation.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import { User } from "@/users/entities/user.entity";
import {
  cleanTables,
  createIntegrationModule,
} from "../helpers/integration-setup";
import { createTestUser } from "../helpers/test-factories";

/** Investment options end to end (docs/specs/super-fund-options.md). */
describe("super fund investment options (integration)", () => {
  jest.setTimeout(120000);
  let module: TestingModule;
  let db: DataSource;
  let options: SuperOptionService;
  let rows: SuperTransactionService;
  let funds: SuperannuationService;
  let userId: string;
  let accountId: string;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      SuperannuationModule,
      TransactionsModule,
      SecuritiesModule,
    ]);
    db = module.get(DataSource);
    options = module.get(SuperOptionService);
    rows = module.get(SuperTransactionService);
    funds = module.get(SuperannuationService);
  });

  afterAll(async () => {
    await module.close();
  });

  const security = async (symbol: string): Promise<string> => {
    const [{ id }] = await db.query(
      `INSERT INTO securities (user_id, symbol, name, security_type, currency_code)
       VALUES ($1, $2, $2, 'SUPER_FUND', 'USD') RETURNING id`,
      [userId, symbol],
    );
    return id;
  };
  const as = <T>(fn: () => Promise<T>): Promise<T> =>
    withUserContext(userId, fn);

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "transactions",
      "superannuation_funds",
      "superannuation_settings",
      "securities",
      "accounts",
      "categories",
      "monthly_account_balances",
      "users",
    ]);
    userId = (await createTestUser(db.getRepository(User))).id;
    accountId = await as(async () => {
      const account = (await module.get(AccountsService).create(userId, {
        name: "Example Super",
        accountType: "INVESTMENT",
        currencyCode: "USD",
        openingBalance: 100000,
      } as never)) as Account;
      await funds.upsertFund(userId, account.id, {
        trackingMethod: "balance",
      } as never);
      return account.id;
    });
  });

  const add = async (symbol: string) => {
    const securityId = await security(symbol);
    const result = await as(() =>
      options.addOption(userId, accountId, { securityId }),
    );
    return result.options.find((o) => o.securityId === securityId)!.id;
  };
  const statement = (optionId: string, date: string, balance: number) =>
    as(() =>
      options.recordBalance(userId, accountId, optionId, { date, balance }),
    );

  it("follows the spec's worked example", async () => {
    const balanced = await add("BAL");
    const aggressive = await add("AGG");
    await statement(balanced, "2025-09-30", 101000);
    await as(() =>
      options.createSwitch(userId, accountId, {
        date: "2025-10-01",
        fromOptionId: balanced,
        toOptionId: aggressive,
        amount: 50500,
      }),
    );
    await as(() =>
      options.setSplit(userId, accountId, {
        effectiveDate: "2025-10-01",
        shares: [{ optionId: aggressive, percent: 100 }],
      }),
    );
    await as(() =>
      rows.create(userId, accountId, {
        date: "2025-11-01",
        type: "employer",
        amount: 1000,
      } as never),
    );
    await statement(balanced, "2025-12-31", 51000);
    await statement(aggressive, "2025-12-31", 53000);

    const view = await as(() => options.list(userId, accountId));
    expect(view.inconsistent).toBeNull();
    expect(view.options.map((o) => [o.symbol, o.balance, o.cost])).toEqual([
      ["BAL", 51000, 50000],
      ["AGG", 53000, 51500],
    ]);
    expect(view.beforeSwitching).toBe(500);

    const summary = await as(() =>
      module.get(PortfolioService).getPortfolioSummary(userId),
    );
    const [held] = summary.holdingsByAccount;
    expect(held.superOptions).toMatchObject({
      options: [
        { symbol: "BAL", value: 51000, cost: 50000, gain: 1000 },
        { symbol: "AGG", value: 53000, cost: 51500, gain: 1500 },
      ],
      beforeSwitching: 500,
    });
    expect(held.totalGainLoss).toBe(3000);
    expect(summary.allocation.map((a) => [a.name, a.value])).toEqual([
      ["AGG", 53000],
      ["BAL", 51000],
    ]);

    // The newest statements lock what came before them.
    await expect(
      as(() => options.deleteSwitch(userId, accountId, view.switches[0].id)),
    ).rejects.toThrow("later statement");
    await expect(as(() => funds.removeFund(userId, accountId))).rejects.toThrow(
      "investment options",
    );
    await expect(
      as(() => options.removeOption(userId, accountId, aggressive)),
    ).rejects.toThrow("cannot be removed");
  });

  it("refuses a switch of more than the source holds, writing nothing", async () => {
    const balanced = await add("BAL");
    const aggressive = await add("AGG");
    await expect(
      as(() =>
        options.createSwitch(userId, accountId, {
          date: "2025-10-01",
          fromOptionId: balanced,
          toOptionId: aggressive,
          amount: 100000.01,
        }),
      ),
    ).rejects.toThrow("more than the option holds");
    const [{ n }] = await db.query(
      `SELECT COUNT(*)::int AS n FROM super_option_switches`,
    );
    expect(n).toBe(0);
  });

  it("needs an option for earnings entered on the fund's form", async () => {
    const balanced = await add("BAL");
    const earnings = { date: "2025-09-30", type: "earnings", amount: 10 };
    await expect(
      as(() => rows.create(userId, accountId, earnings as never)),
    ).rejects.toThrow("investment option");
    await as(() =>
      rows.create(userId, accountId, {
        ...earnings,
        optionId: balanced,
      } as never),
    );
    const view = await as(() => options.list(userId, accountId));
    expect(view.options[0]).toMatchObject({ balance: 100010, cost: 100000 });
  });
});
