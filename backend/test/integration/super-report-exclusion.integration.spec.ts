import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import {
  AccountSubType,
  AccountType,
} from "@/accounts/entities/account.entity";
import { ReportCurrencyService } from "@/built-in-reports/report-currency.service";
import { BudgetGeneratorService } from "@/budgets/budget-generator.service";
import { queryCategorySpending } from "@/budgets/budget-spending.util";
import { BudgetCategory } from "@/budgets/entities/budget-category.entity";
import { superFundAccountExclusionSql } from "@/common/asset-value-change-filter.util";
import { withUserContext } from "@/common/db/with-context";
import {
  CustomReport,
  DirectionFilter,
  GroupByType,
  MetricType,
  ReportViewType,
  TimeframeType,
} from "@/reports/entities/custom-report.entity";
import { ReportsService } from "@/reports/reports.service";
import { TransactionSplit } from "@/transactions/entities/transaction-split.entity";
import { Transaction } from "@/transactions/entities/transaction.entity";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import {
  createTestAccount,
  createTestCategory,
} from "../helpers/test-factories";

/**
 * Super rows stay out of budgets and custom reports (docs/specs/
 * superannuation.md 5e). One category holds 10 in a bank account, 200 in a
 * saved fund's cash half and 3000 in a fund recognised by its security.
 */
describe("super funds outside budgets and custom reports (integration)", () => {
  jest.setTimeout(120000);
  let module: TestingModule;
  let db: DataSource;
  let reports: ReportsService;
  let userId: string;
  let categoryId: string;
  const ids: Record<"bank" | "savedCash" | "detected" | "shares", string> = {
    bank: "",
    savedCash: "",
    detected: "",
    shares: "",
  };

  beforeAll(async () => {
    module = await createIntegrationModule([]);
    db = module.get(DataSource);
    reports = new ReportsService(
      db,
      {} as never,
      { record: jest.fn() } as never,
      new ReportCurrencyService(db, {
        getRateIndex: async () => new Map(),
      } as never),
    );
  });

  afterAll(async () => {
    await module.close();
  });

  const account = async (
    name: string,
    subType: AccountSubType | null,
    type = AccountType.INVESTMENT,
  ) =>
    (
      await createTestAccount(db, userId, {
        name,
        accountType: type,
        accountSubType: subType,
        currencyCode: "USD",
      } as never)
    ).id;

  const trade = (accountId: string, securityId: string) =>
    db.query(
      `INSERT INTO investment_transactions
         (user_id, account_id, security_id, action, transaction_date, quantity, price, total_amount)
       VALUES ($1, $2, $3, 'BUY', '2026-01-05', 1, 1, 1)`,
      [userId, accountId, securityId],
    );
  const security = async (symbol: string, type: string) =>
    (
      await db.query(
        `INSERT INTO securities (user_id, symbol, name, security_type, currency_code)
         VALUES ($1, $2, $2, $3, 'USD') RETURNING id`,
        [userId, symbol, type],
      )
    )[0].id as string;

  beforeEach(async () => {
    await cleanTables(db, [
      "budgets",
      "custom_reports",
      "investment_transactions",
      "securities",
      "superannuation_funds",
      "transactions",
      "accounts",
      "categories",
      "users",
    ]);
    await db.query(
      `INSERT INTO currencies (code, name, symbol, decimal_places)
       VALUES ('USD', 'US Dollar', '$', 2) ON CONFLICT DO NOTHING`,
    );
    userId = (await createTestUserDirect(db)).id;
    categoryId = (await createTestCategory(db, userId, { name: "Fees" })).id;
    ids.bank = await account("Bank", null, AccountType.CHEQUING);
    ids.savedCash = await account("Saved cash", AccountSubType.INVESTMENT_CASH);
    const brokerage = await account(
      "Saved brokerage",
      AccountSubType.INVESTMENT_BROKERAGE,
    );
    await db.query(`UPDATE accounts SET linked_account_id = $2 WHERE id = $1`, [
      brokerage,
      ids.savedCash,
    ]);
    await db.query(
      `INSERT INTO superannuation_funds (user_id, account_id) VALUES ($1, $2)`,
      [userId, brokerage],
    );
    ids.detected = await account("Detected", null);
    await trade(ids.detected, await security("SUP", "SUPER_FUND"));
    ids.shares = await account("Shares", null);
    await trade(ids.shares, await security("ETF1", "ETF"));

    for (const [accountId, amount] of [
      [ids.bank, -10],
      [ids.savedCash, -200],
      [ids.detected, -3000],
    ] as const) {
      await db.query(
        `INSERT INTO transactions (user_id, account_id, category_id, transaction_date, amount, currency_code)
         VALUES ($1, $2, $3, '2026-03-10', $4, 'USD')`,
        [userId, accountId, categoryId, amount],
      );
    }
  });

  it("recognises saved and detected funds, also once closed, and nothing else", async () => {
    await db.query(`UPDATE accounts SET is_closed = true WHERE id = $1`, [
      ids.detected,
    ]);
    const rows: { name: string }[] = await db.query(
      `SELECT a.name FROM accounts a
        WHERE a.user_id = $1 AND ${superFundAccountExclusionSql("a.user_id", "a.id")}
        ORDER BY a.name`,
      [userId],
    );
    expect(rows.map((r) => r.name)).toEqual(["Bank", "Shares"]);
  });

  it("counts only the row outside super on a budget line", async () => {
    const [{ id: budgetId }] = await db.query(
      `INSERT INTO budgets (user_id, name, budget_type, period_start, currency_code)
       VALUES ($1, 'Household', 'MONTHLY', '2026-03-01', 'USD') RETURNING id`,
      [userId],
    );
    const line = { budgetId, categoryId, isTransfer: false, isIncome: false };
    const { spendingMap } = await withUserContext(userId, () =>
      queryCategorySpending(
        db.getRepository(Transaction),
        db.getRepository(TransactionSplit),
        userId,
        [line as BudgetCategory],
        "2026-03-01",
        "2026-03-31",
      ),
    );
    expect(spendingMap.get(categoryId)).toBe(-10);
  });

  it("suggests a budget from the row outside super alone", async () => {
    await db.query(
      `UPDATE transactions SET transaction_date = date_trunc('month', CURRENT_DATE)::date - 10 WHERE user_id = $1`,
      [userId],
    );
    const { categories } = await withUserContext(userId, () =>
      new BudgetGeneratorService(db).generate(userId, { analysisMonths: 3 }),
    );
    const fees = categories.find((c) => c.categoryId === categoryId);
    expect(fees?.max).toBe(10);
  });

  const total = async (filters: CustomReport["filters"]) => {
    const report = await db.getRepository(CustomReport).save(
      db.getRepository(CustomReport).create({
        userId,
        name: "Fees",
        viewType: ReportViewType.TABLE,
        timeframeType: TimeframeType.CUSTOM,
        groupBy: GroupByType.CATEGORY,
        filters,
        config: {
          metric: MetricType.TOTAL_AMOUNT,
          includeTransfers: false,
          direction: DirectionFilter.EXPENSES_ONLY,
          customStartDate: "2026-03-01",
          customEndDate: "2026-03-31",
        },
      } as never),
    );
    const result = await withUserContext(userId, () =>
      reports.execute(userId, (report as unknown as CustomReport).id),
    );
    return result.summary.total;
  };

  it("leaves super out of a custom report unless it names the account", async () => {
    expect(await total({})).toBe(-10);
    expect(await total({ categoryIds: [categoryId] })).toBe(-10);
    expect(await total({ accountIds: [ids.savedCash] })).toBe(-200);
    expect(
      await total({
        filterGroups: [
          { conditions: [{ field: "account", value: [ids.detected] }] },
        ],
      } as never),
    ).toBe(-3000);
  });
});
