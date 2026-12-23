import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import {
  Account,
  AccountSubType,
  AccountType,
} from "@/accounts/entities/account.entity";
import { CapitalGainsModule } from "@/capital-gains/capital-gains.module";
import { CapitalGainsService } from "@/capital-gains/capital-gains.service";
import { withUserContext } from "@/common/db/with-context";
import { InvestmentAction } from "@/securities/entities/investment-transaction.entity";
import { InvestmentTransactionsService } from "@/securities/investment-transactions.service";
import { SecuritiesModule } from "@/securities/securities.module";
import { SecuritiesService } from "@/securities/securities.service";
import { settlePendingPriceWrites } from "@/securities/security-price.service";
import { UserPreference } from "@/users/entities/user-preference.entity";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";

/**
 * Capital gains for tax against real rows (docs/specs/capital-gains-tax.md):
 * trades entered through the ledger's own service, the settings written to and
 * read back from `user_preferences`, and a super fund left out by its SQL.
 */
describe("capital gains for tax (integration)", () => {
  jest.setTimeout(120000);

  let module: TestingModule;
  let db: DataSource;
  let userId: string;
  let brokerageId: string;
  let securityId: string;

  const asUser = <T>(fn: () => Promise<T>): Promise<T> =>
    withUserContext(userId, fn);
  const trade = (
    action: InvestmentAction,
    transactionDate: string,
    quantity: number,
    price: number,
    commission = 0,
  ) =>
    asUser(() =>
      module.get(InvestmentTransactionsService).create(userId, {
        accountId: brokerageId,
        securityId,
        action,
        transactionDate,
        quantity,
        price,
        commission,
      } as never),
    );
  const year = (fy: number) =>
    asUser(() => module.get(CapitalGainsService).getYear(userId, fy));

  beforeAll(async () => {
    module = await createIntegrationModule([
      CapitalGainsModule,
      SecuritiesModule,
    ]);
    db = module.get(DataSource);
  });

  afterAll(async () => {
    await settlePendingPriceWrites();
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "superannuation_funds",
      "holdings",
      "investment_transactions",
      "securities",
      "transactions",
      "accounts",
      "monthly_account_balances",
      "users",
    ]);
    await db.query(
      `INSERT INTO currencies (code, name, symbol, decimal_places)
       VALUES ('AUD', 'Australian Dollar', '$', 2) ON CONFLICT DO NOTHING`,
    );
    userId = (await createTestUserDirect(db)).id;
    await db.getRepository(UserPreference).save({
      userId,
      defaultCurrency: "AUD",
      financialYearStartMonth: 7,
    });
    const cash = await createTestAccount(db, userId, {
      name: "Brokerage cash",
      currencyCode: "AUD",
      openingBalance: 10000,
      currentBalance: 10000,
    });
    await db.manager.update(Account, cash.id, {
      accountType: AccountType.INVESTMENT,
      accountSubType: AccountSubType.INVESTMENT_CASH,
    });
    const brokerage = await createTestAccount(db, userId, {
      name: "Brokerage",
      currencyCode: "AUD",
    });
    await db.manager.update(Account, brokerage.id, {
      accountType: AccountType.INVESTMENT,
      accountSubType: AccountSubType.INVESTMENT_BROKERAGE,
      linkedAccountId: cash.id,
    });
    brokerageId = brokerage.id;
    securityId = (
      await asUser(() =>
        module.get(SecuritiesService).create(userId, {
          symbol: "EXM",
          name: "Example Mining Ltd",
          securityType: "STOCK",
          currencyCode: "AUD",
        } as never),
      )
    ).id;
    // 990 + 10 brokerage and 1,490 + 10; sold for 2,410 less 10.
    await trade(InvestmentAction.BUY, "2024-01-10", 100, 9.9, 10);
    await trade(InvestmentAction.BUY, "2025-12-01", 100, 14.9, 10);
    await trade(InvestmentAction.SELL, "2026-02-01", 100, 24.1, 10);
  });

  it("uses brokerage on both sides and each parcel's own cost", async () => {
    const result = await year(2026);
    expect(result.disposals).toHaveLength(1);
    expect(result.disposals[0]).toMatchObject({
      symbol: "EXM",
      proceeds: 2400,
      cost: 1000,
      gain: 1400,
    });
    expect(result.summary?.netCapitalGain).toBe(700);
  });

  it("keeps a sale's choice and the stated losses", async () => {
    const service = module.get(CapitalGainsService);
    const saleId = (await year(2026)).disposals[0].transactionId;
    await trade(InvestmentAction.SELL, "2026-03-01", 100, 14, 0);
    // Second sale takes the 2025 parcel: 1,400 less 1,500.
    expect((await year(2026)).summary?.netCapitalGain).toBe(650);

    await asUser(() => service.setSaleMethod(userId, saleId, "lowestGain"));
    await asUser(() => service.setOpeningLoss(userId, 2026, 100));
    const result = await year(2026);
    // Taxable a unit: 7.00 old, 9.00 new, so the old parcel still goes first.
    expect(result.disposals.map((d) => [d.method, d.gain])).toEqual([
      ["lowestGain", 1400],
      ["fifo", -100],
    ]);
    expect(result.openingLoss).toEqual({ financialYear: 2026, amount: 100 });
    expect(result.summary).toMatchObject({
      lossesBroughtForward: 100,
      netCapitalGain: 600,
    });
    await asUser(() => service.setOpeningLoss(userId, 2026, null));
    expect((await year(2026)).openingLoss).toBeNull();
  });

  it("leaves a super fund's sales out", async () => {
    await db.query(
      `INSERT INTO superannuation_funds (user_id, account_id) VALUES ($1, $2)`,
      [userId, brokerageId],
    );
    const result = await year(2026);
    expect(result.disposals).toEqual([]);
    expect(result.summary?.netCapitalGain).toBe(0);
  });
});
