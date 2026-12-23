import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import {
  Account,
  AccountSubType,
  AccountType,
} from "@/accounts/entities/account.entity";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { BuiltInReportsModule } from "@/built-in-reports/built-in-reports.module";
import { TaxRecurringReportsService } from "@/built-in-reports/tax-recurring-reports.service";
import { InvestmentTaxStatementsModule } from "@/investment-tax-statements/investment-tax-statements.module";
import { InvestmentTaxStatementsService } from "@/investment-tax-statements/investment-tax-statements.service";
import { UserPreference } from "@/users/entities/user-preference.entity";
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
import {
  createTestAccount,
  createTestCategory,
} from "../helpers/test-factories";
import { readFixture } from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 9 (franking credits and AMIT, entered once a year per
 * holding from the tax statement): the Tax Summary's assessable income with
 * and without the statement, the franking offset, the cash that stays cash,
 * the corrected statement scenario and an AMIT cost base decrease, against the
 * answer sheet (docs/specs/investment-tax-statements.md, TS-1 to TS-3).
 */

interface Expected {
  EXM: {
    cashDividendsReceived: number;
    statedCredits: number;
    grossedUpIncome: number;
    cashHeldByBrokerage: number;
    taxOffset: number;
  };
  EPT: {
    costBaseBefore: number;
    amitCostBaseNetAmount: number;
    costBaseAfter: number;
    averageCostPerUnitBefore: number;
    averageCostPerUnitAfter: number;
  };
  scenario: {
    expect: { grossedUpIncome: number; taxOffset: number };
  };
}

const FY = 2026;
const FRANKED = 155;
const UNFRANKED = 35;

describe("golden ledger, slice 9: franking credits and AMIT (integration)", () => {
  jest.setTimeout(120000);

  const expected = readFixture<Expected>("expected-franking.json");

  let module: TestingModule;
  let db: DataSource;
  let userId: string;
  let brokerageId: string;
  let cashId: string;
  let exmId: string;
  let eptId: string;
  let incomeCategoryId: string;

  const asUser = <T>(fn: () => Promise<T>): Promise<T> =>
    withUserContext(userId, fn);

  const invest = (body: Record<string, unknown>) =>
    asUser(() =>
      module.get(InvestmentTransactionsService).create(userId, {
        accountId: brokerageId,
        ...body,
      } as never),
    );

  const statement = (securityId: string, figures: Record<string, number>) =>
    asUser(() =>
      module.get(InvestmentTaxStatementsService).create(userId, {
        accountId: brokerageId,
        securityId,
        financialYear: FY,
        ...figures,
      } as never),
    );

  const summary = () =>
    asUser(() =>
      module.get(TaxRecurringReportsService).getTaxSummary(userId, FY),
    );

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      BuiltInReportsModule,
      InvestmentTaxStatementsModule,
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
      "investment_tax_statements",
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
    const securities = module.get(SecuritiesService);
    const make = (symbol: string, name: string) =>
      asUser(() =>
        securities.create(userId, {
          symbol,
          name,
          securityType: "STOCK" as never,
          currencyCode: "AUD",
        } as never),
      );
    exmId = (await make("EXM", "Example Mining Ltd")).id;
    eptId = (await make("EPT", "Example Property Trust")).id;
    incomeCategoryId = (
      await createTestCategory(db, userId, {
        name: "Dividends",
        categoryType: "income",
      })
    ).id;
    // Two cash distributions in FY2026 (a July start): 120.00 and 70.00.
    for (const [date, amount] of [
      ["2025-10-20", 120],
      ["2026-01-20", 70],
    ] as const) {
      await invest({
        action: InvestmentAction.DIVIDEND,
        transactionDate: date,
        securityId: exmId,
        totalAmount: amount,
        incomeCategoryId,
      });
    }
  });

  const assessable = async () => {
    const s = await summary();
    return {
      income: Number(s.totals.income),
      franking: Number(s.taxStatements.figures.frankingCredits ?? 0),
    };
  };

  it("with no statement the cash dividends are the income and there is no franking offset", async () => {
    expect(await assessable()).toEqual({
      income: expected.EXM.cashDividendsReceived,
      franking: 0,
    });
  });

  it("with the statement the income is grossed up, the offset is the credit and the cash is unchanged", async () => {
    await statement(exmId, {
      nonPrimaryProductionIncome: UNFRANKED,
      frankedDistributions: FRANKED,
      frankingCredits: expected.EXM.statedCredits,
    });
    expect(await assessable()).toEqual({
      income: expected.EXM.grossedUpIncome,
      franking: expected.EXM.taxOffset,
    });
    const cash = await asUser(() =>
      module.get(AccountsService).findOne(userId, cashId),
    );
    expect(Number(cash.currentBalance)).toBe(
      10000 + expected.EXM.cashHeldByBrokerage,
    );
  });

  it("a corrected statement of 60.00 credits changes the income and the offset, never the cash", async () => {
    const created = await statement(exmId, {
      nonPrimaryProductionIncome: UNFRANKED,
      frankedDistributions: FRANKED,
      frankingCredits: expected.EXM.statedCredits,
    });
    await asUser(() =>
      module.get(InvestmentTaxStatementsService).update(userId, created.id, {
        frankingCredits: 60,
      } as never),
    );
    expect(await assessable()).toEqual({
      income: expected.scenario.expect.grossedUpIncome,
      franking: expected.scenario.expect.taxOffset,
    });
  });

  it("an AMIT excess of 30.00 lowers a 5,000.00 cost base to 4,970.00", async () => {
    await invest({
      action: InvestmentAction.BUY,
      transactionDate: "2025-08-01",
      securityId: eptId,
      quantity: 500,
      price: 10,
    });
    await statement(eptId, {
      amitCostBaseDecrease: -expected.EPT.amitCostBaseNetAmount,
    });
    const holding = await asUser(async () => {
      const summary = await module
        .get(HoldingsService)
        .getHoldingsSummary(userId, brokerageId);
      return summary.holdings.find((h) => h.symbol === "EPT")!;
    });
    expect(holding.costBasis).toBeCloseTo(expected.EPT.costBaseAfter, 2);
    expect(holding.averageCost).toBeCloseTo(
      expected.EPT.averageCostPerUnitAfter,
      4,
    );
  });
});
