import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";

import { NetWorthModule } from "@/net-worth/net-worth.module";
import { NetWorthService } from "@/net-worth/net-worth.service";
import { PortfolioPeriodResultService } from "@/net-worth/portfolio-period-result.service";
import { PortfolioPeriodResultsBatchService } from "@/net-worth/portfolio-period-results-batch.service";
import { PortfolioTwrSeriesService } from "@/net-worth/portfolio-twr-series.service";
import { SecurityPeriodResultsService } from "@/net-worth/security-period-results.service";
import { PortfolioService } from "@/securities/portfolio.service";
import { AccountType } from "@/accounts/entities/account.entity";
import {
  Transaction,
  TransactionStatus,
} from "@/transactions/entities/transaction.entity";
import { withUserContext } from "@/common/db/with-context";
import {
  createIntegrationModule,
  cleanTables,
  createTestUserDirect,
} from "../helpers/integration-setup";
import {
  createTestAccount,
  createTestCategory,
} from "../helpers/test-factories";

/**
 * Super tracked by statement balance in the investment figures, over the real
 * SQL (`docs/specs/superannuation.md` 5f, worked example): 100,000 held before
 * the first row, a 10,000 contribution and 1,500 of contributions tax on
 * 1 January, and a statement on 30 June that adds 8,500 of earnings.
 */
describe("statement balance returns (integration)", () => {
  let module: TestingModule;
  let dataSource: DataSource;
  let userId: string;
  let accountId: string;
  let earningsId: string;

  const row = (
    transactionDate: string,
    amount: number,
    categoryId: string | null = null,
    status = TransactionStatus.UNRECONCILED,
  ) =>
    dataSource.manager.save(
      dataSource.manager.create(Transaction, {
        userId,
        accountId,
        transactionDate,
        amount,
        categoryId,
        currencyCode: "AUD",
        exchangeRate: 1,
        status,
      } as never),
    );
  const period = (startDate: string, endDate: string) =>
    withUserContext(userId, () =>
      module.get(PortfolioPeriodResultService).getPeriodResult(userId, {
        startDate,
        endDate,
        displayCurrency: "AUD",
      }),
    );

  beforeAll(async () => {
    module = await createIntegrationModule([NetWorthModule]);
    dataSource = module.get(DataSource);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(dataSource, [
      "superannuation_funds",
      "superannuation_settings",
      "transactions",
      "accounts",
      "categories",
      "users",
    ]);
    userId = (await createTestUserDirect(dataSource)).id;
    await dataSource.query(
      `INSERT INTO currencies (code, name, symbol, decimal_places)
       VALUES ('AUD', 'Australian Dollar', '$', 2) ON CONFLICT DO NOTHING`,
    );
    accountId = (
      await createTestAccount(dataSource, userId, {
        name: "Example Super",
        accountType: AccountType.INVESTMENT,
        currencyCode: "AUD",
        openingBalance: 100_000,
        currentBalance: 117_000,
      })
    ).id;
    earningsId = (
      await createTestCategory(dataSource, userId, {
        name: "Super investment earnings",
        isIncome: true,
      })
    ).id;
    await dataSource.query(
      `UPDATE accounts SET asset_category_id = $2 WHERE id = $1`,
      [accountId, earningsId],
    );
    await dataSource.query(
      `INSERT INTO superannuation_funds (user_id, account_id, tracking_method)
       VALUES ($1, $2, 'balance')`,
      [userId, accountId],
    );
    await row("2026-01-01", 10_000);
    await row("2026-01-01", -1_500);
    await row("2026-03-01", 999, null, TransactionStatus.VOID);
    await row("2026-06-30", 8_500, earningsId);
  });

  it("returns the earnings alone, over the balance", async () => {
    const result = await period("2025-12-31", "2026-06-30");
    expect(result).toMatchObject({
      investedValueStart: 0,
      investedValueEnd: 117_000,
      investmentCapitalFlows: 108_500,
      investmentPnl: 8_500,
      investedReasons: [],
      statementFunds: [
        {
          accountId,
          name: "Example Super",
          lastStatementDate: "2026-06-30",
        },
      ],
    });
    // 117,000 / 108,500
    expect(result.investmentReturnPercent).toBeCloseTo(7.83, 1);
  });

  it("answers the all-time window from the first recorded day, on every route", async () => {
    await withUserContext(userId, async () => {
      const opts = { endDate: "2026-06-30", displayCurrency: "AUD" };
      const single = await module
        .get(PortfolioPeriodResultService)
        .getPeriodResult(userId, { ...opts, period: "all" });
      expect(single.startDate).toBe("2025-12-31");

      const batch = await module
        .get(PortfolioPeriodResultsBatchService)
        .getPeriodResults(userId, opts);
      expect(batch.periods.all).toEqual(single);

      const line = await module
        .get(PortfolioTwrSeriesService)
        .getSeries(userId, { ...opts, period: "all" });
      expect(line.points[line.points.length - 1].returnPercent).toBe(
        single.investmentReturnPercent,
      );

      const rows = await module
        .get(SecurityPeriodResultsService)
        .getSecurityPeriodResults(userId, { ...opts, period: "all" });
      expect(rows.unattributedPnl).toBe(0);
      expect(rows.securities).toEqual([
        expect.objectContaining({
          securityId: accountId,
          name: "Example Super",
          statementBalance: 117_000,
          investmentPnl: single.investmentPnl,
          investmentReturnPercent: single.investmentReturnPercent,
        }),
      ]);
    });
  });

  it("counts a fee against the return, unlike contributions tax", async () => {
    const fees = await createTestCategory(dataSource, userId, {
      name: "Super fees",
      isIncome: false,
    });
    await dataSource.query(
      `INSERT INTO superannuation_settings
         (user_id, concessional_cap, non_concessional_cap, currency_code, fees_category_id)
       VALUES ($1, 1, 1, 'AUD', $2)`,
      [userId, fees.id],
    );
    await row("2026-03-31", -500, fees.id);
    const result = await period("2025-12-31", "2026-06-30");
    expect(result.investmentCapitalFlows).toBe(108_500);
    expect(result.investmentPnl).toBe(8_000);
  });

  it("takes the default fees category while no settings are saved", async () => {
    const fees = await createTestCategory(dataSource, userId, {
      name: "Super Fees",
      isIncome: false,
    });
    await row("2026-03-31", -500, fees.id);
    expect((await period("2025-12-31", "2026-06-30")).investmentPnl).toBe(
      8_000,
    );
    // Saved with no fees category, a fee is money out like any other.
    await dataSource.query(
      `INSERT INTO superannuation_settings
         (user_id, concessional_cap, non_concessional_cap, currency_code)
       VALUES ($1, 1, 1, 'AUD')`,
      [userId],
    );
    expect((await period("2025-12-31", "2026-06-30")).investmentPnl).toBe(
      8_500,
    );
  });

  it("withholds a window with no statement in it", async () => {
    const result = await period("2026-06-30", "2026-09-30");
    expect(result.investmentReturnPercent).toBeNull();
    expect(result.investedReasons).toEqual(["noStatement"]);
  });

  it("draws the balance as a band of its own, not as cash", async () => {
    const breakdown = await withUserContext(userId, () =>
      module.get(NetWorthService).getInvestmentBreakdown(userId, {
        granularity: "daily",
        startDate: "2026-06-29",
        endDate: "2026-06-30",
        displayCurrency: "AUD",
      }),
    );
    expect(breakdown.series).toEqual([
      expect.objectContaining({ key: accountId, name: "Example Super" }),
    ]);
    expect(breakdown.points.map((p) => p.values[accountId])).toEqual([
      108_500, 117_000,
    ]);
  });

  it("shows what was put in as the cost and the earnings as the gain", async () => {
    const feesId = (
      await createTestCategory(dataSource, userId, { name: "Super fees" })
    ).id;
    await dataSource.query(
      `INSERT INTO superannuation_settings
         (user_id, concessional_cap, non_concessional_cap, currency_code, fees_category_id)
       VALUES ($1, 1, 1, 'AUD', $2)`,
      [userId, feesId],
    );
    await row("2026-06-30", -500, feesId);
    await dataSource.query(
      `UPDATE accounts SET current_balance = 116500 WHERE id = $1`,
      [accountId],
    );
    await dataSource.query(
      `INSERT INTO user_preferences (user_id, default_currency) VALUES ($1, 'AUD')
       ON CONFLICT (user_id) DO UPDATE SET default_currency = 'AUD'`,
      [userId],
    );
    const plainCash = await createTestAccount(dataSource, userId, {
      name: "Idle",
      accountType: AccountType.INVESTMENT,
      currencyCode: "AUD",
      openingBalance: 1_000,
      currentBalance: 1_000,
    });

    const summary = await withUserContext(userId, () =>
      module
        .get(PortfolioService, { strict: false })
        .getPortfolioSummary(userId),
    );
    const byId = new Map(
      summary.holdingsByAccount.map((a) => [a.accountId, a]),
    );

    // 8,500 of earnings less a 500 fee, over the 108,500 put in.
    expect(byId.get(accountId)).toMatchObject({
      cashBalance: 116_500,
      statementCapital: 108_500,
      gainCostBasis: 108_500,
      totalGainLoss: 8_000,
      netInvested: 108_500,
    });
    expect(byId.get(accountId)?.totalGainLossPercent).toBeCloseTo(7.3733, 3);
    expect(byId.get(plainCash.id)).toMatchObject({
      statementCapital: null,
      totalGainLoss: 0,
      netInvested: 1_000,
    });
    expect(summary).toMatchObject({
      totalCashValue: 1_000,
      totalHoldingsValue: 116_500,
      totalCostBasis: 108_500,
      totalGainLoss: 8_000,
      totalNetInvested: 109_500,
      totalPortfolioValue: 117_500,
      totalGainOverNetInvested: 8_000,
    });
    expect(
      summary.allocation.map(({ name, type, value }) => [name, type, value]),
    ).toEqual([
      ["Example Super", "security", 116_500],
      ["Cash", "cash", 1_000],
    ]);
  });

  it("leaves a unit-tracked fund's cash as cash", async () => {
    await dataSource.query(
      `UPDATE superannuation_funds SET tracking_method = 'units'`,
    );
    const result = await period("2025-12-31", "2026-06-30");
    expect(result.investedValueEnd).toBe(0);
    expect(result.statementFunds).toEqual([]);
  });
});
