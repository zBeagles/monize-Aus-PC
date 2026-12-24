import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";

import { NetWorthModule } from "@/net-worth/net-worth.module";
import { NetWorthService } from "@/net-worth/net-worth.service";
import { PortfolioPeriodResultService } from "@/net-worth/portfolio-period-result.service";
import { PortfolioPeriodResultsBatchService } from "@/net-worth/portfolio-period-results-batch.service";
import { PortfolioTwrSeriesService } from "@/net-worth/portfolio-twr-series.service";
import { SecurityPeriodResultsService } from "@/net-worth/security-period-results.service";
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

  it("leaves a unit-tracked fund's cash as cash", async () => {
    await dataSource.query(
      `UPDATE superannuation_funds SET tracking_method = 'units'`,
    );
    const result = await period("2025-12-31", "2026-06-30");
    expect(result.investedValueEnd).toBe(0);
    expect(result.statementFunds).toEqual([]);
  });
});
