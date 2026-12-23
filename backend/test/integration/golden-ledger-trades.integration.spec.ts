import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import {
  Account,
  AccountSubType,
  AccountType,
} from "@/accounts/entities/account.entity";
import { AccountsService } from "@/accounts/accounts.service";
import { AccountsModule } from "@/accounts/accounts.module";
import { withUserContext } from "@/common/db/with-context";
import { HoldingsService } from "@/securities/holdings.service";
import { InvestmentAction } from "@/securities/entities/investment-transaction.entity";
import { InvestmentTransactionsService } from "@/securities/investment-transactions.service";
import { SecuritiesModule } from "@/securities/securities.module";
import { SecuritiesService } from "@/securities/securities.service";
import { settlePendingPriceWrites } from "@/securities/security-price.service";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";
import { readFixture } from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 5 (ASX trades): shares, cost and brokerage cash after
 * each of six steps (two buys, a cash dividend, a reinvestment, a 2-for-1
 * split and a part sale) against the answer sheet worked by hand from
 * docs/specs/investment-charges.md (average cost, commission in the basis of a
 * buy and off the proceeds of a sale; a split multiplies shares and leaves
 * cost unchanged; INV-TRADE-001).
 */

interface Trade {
  key: string;
  date: string;
  action: string;
  quantity?: number;
  price?: number;
  commission?: number;
  netDeposited?: number;
}

interface TradesFile {
  accounts: { opening: number }[];
  security: { symbol: string; name: string; currency: string };
  trades: Trade[];
}

interface Expected {
  steps: {
    key: string;
    sharesAfter: number;
    costAfter: number;
    cashAfter: number;
  }[];
  holding: { shares: number; totalCost: number };
  brokerageCash: number;
  scenario: {
    expect: {
      shares: number;
      totalCost: number;
      brokerageCash: number;
    };
  };
}

describe("golden ledger, slice 5: ASX trades (integration)", () => {
  jest.setTimeout(120000);

  const file = readFixture<TradesFile>("ledger-trades.json");
  const expected = readFixture<Expected>("expected-trades.json");

  let module: TestingModule;
  let db: DataSource;
  let userId: string;
  let brokerageId: string;
  let cashId: string;
  let securityId: string;

  const asUser = <T>(fn: () => Promise<T>): Promise<T> =>
    withUserContext(userId, fn);

  beforeAll(async () => {
    module = await createIntegrationModule([AccountsModule, SecuritiesModule]);
    db = module.get(DataSource);
  });

  afterAll(async () => {
    await settlePendingPriceWrites();
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "holdings",
      "investment_transaction_charges",
      "investment_transactions",
      "securities",
      "transaction_splits",
      "transactions",
      "accounts",
      "categories",
      "payees",
      "monthly_account_balances",
      "users",
    ]);
    await db.query(
      `INSERT INTO currencies (code, name, symbol, decimal_places)
       VALUES ('AUD', 'Australian Dollar', '$', 2) ON CONFLICT DO NOTHING`,
    );
    userId = (await createTestUserDirect(db)).id;
    const opening = file.accounts[0].opening;
    const cash = await createTestAccount(db, userId, {
      name: "Brokerage cash",
      currencyCode: "AUD",
      openingBalance: opening,
      currentBalance: opening,
    });
    await db.manager.update(Account, cash.id, {
      accountType: AccountType.INVESTMENT,
      accountSubType: AccountSubType.INVESTMENT_CASH,
    });
    cashId = cash.id;
    const brokerage = await createTestAccount(db, userId, {
      name: "Brokerage",
      currencyCode: "AUD",
      openingBalance: 0,
      currentBalance: 0,
    });
    await db.manager.update(Account, brokerage.id, {
      accountType: AccountType.INVESTMENT,
      accountSubType: AccountSubType.INVESTMENT_BROKERAGE,
      linkedAccountId: cashId,
    });
    brokerageId = brokerage.id;
    securityId = (
      await asUser(() =>
        module.get(SecuritiesService).create(userId, {
          symbol: file.security.symbol,
          name: file.security.name,
          securityType: "STOCK" as never,
          currencyCode: file.security.currency,
        } as never),
      )
    ).id;
  });

  const enter = (t: Trade) =>
    asUser(() =>
      module.get(InvestmentTransactionsService).create(userId, {
        accountId: brokerageId,
        action: t.action as InvestmentAction,
        transactionDate: t.date,
        securityId,
        quantity: t.quantity,
        price: t.price,
        commission: t.commission,
        ...(t.netDeposited !== undefined
          ? { totalAmount: t.netDeposited }
          : {}),
      } as never),
    );

  const position = () =>
    asUser(async () => {
      const summary = await module
        .get(HoldingsService)
        .getHoldingsSummary(userId, brokerageId);
      const holding = summary.holdings[0];
      const cash = await module.get(AccountsService).findOne(userId, cashId);
      return {
        shares: holding?.quantity ?? 0,
        cost: holding?.costBasis ?? 0,
        cash: Number(cash.currentBalance),
      };
    });

  it("each step leaves the sheet's shares, cost and cash", async () => {
    for (const step of expected.steps) {
      const trade = file.trades.find((t) => t.key === step.key)!;
      await enter(trade);
      const got = await position();
      expect({
        step: step.key,
        shares: got.shares,
        cash: got.cash,
      }).toEqual({
        step: step.key,
        shares: step.sharesAfter,
        cash: step.cashAfter,
      });
      expect(got.cost).toBeCloseTo(step.costAfter, 2);
    }
    const end = await position();
    expect(end.shares).toBe(expected.holding.shares);
    expect(end.cost).toBeCloseTo(expected.holding.totalCost, 2);
    expect(end.cash).toBe(expected.brokerageCash);
  });

  it("selling 10 more shares at 26.00 with 10.00 commission takes shares, cost and cash to the sheet's", async () => {
    for (const trade of file.trades) await enter(trade);
    await enter({
      key: "s2",
      date: "2026-07-10",
      action: "SELL",
      quantity: 10,
      price: 26,
      commission: 10,
    });
    const want = expected.scenario.expect;
    const got = await position();
    expect(got.shares).toBe(want.shares);
    expect(got.cost).toBeCloseTo(want.totalCost, 2);
    expect(got.cash).toBe(want.brokerageCash);
  });
});
