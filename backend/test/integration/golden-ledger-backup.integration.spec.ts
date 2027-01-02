import * as fs from "fs";
import * as path from "path";
import { randomBytes } from "crypto";
import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import {
  Account,
  AccountSubType,
  AccountType,
} from "@/accounts/entities/account.entity";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { BackupModule } from "@/backup/backup.module";
import { BackupService } from "@/backup/backup.service";
import { CurrenciesModule } from "@/currencies/currencies.module";
import { ExchangeRate } from "@/currencies/entities/exchange-rate.entity";
import { HouseholdMembersModule } from "@/household-members/household-members.module";
import { HouseholdMembersService } from "@/household-members/household-members.service";
import { InvestmentTaxStatementsModule } from "@/investment-tax-statements/investment-tax-statements.module";
import { InvestmentTaxStatementsService } from "@/investment-tax-statements/investment-tax-statements.service";
import { ScheduledTransactionsModule } from "@/scheduled-transactions/scheduled-transactions.module";
import { ScheduledTransactionsService } from "@/scheduled-transactions/scheduled-transactions.service";
import { SecuritiesModule } from "@/securities/securities.module";
import { SecuritiesService } from "@/securities/securities.service";
import { InvestmentAction } from "@/securities/entities/investment-transaction.entity";
import { InvestmentTransactionsService } from "@/securities/investment-transactions.service";
import { settlePendingPriceWrites } from "@/securities/security-price.service";
import { SuperannuationModule } from "@/superannuation/superannuation.module";
import { SuperannuationService } from "@/superannuation/superannuation.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { withUserContext } from "@/common/db/with-context";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";
import {
  enterTransaction,
  loadLedger,
  readFixture,
  type LedgerFile,
  type LoadedLedger,
} from "../helpers/golden-ledger-loader";

/**
 * G10: the golden household as one restorable backup, for trying the same
 * figures by hand in a live Monize (docs/future-plans/golden-ledger-regression-
 * tasks.md). The file is the app's own export of one user holding banking, the
 * loan with its offsets, super for two people, the USD account, the scheduled
 * rent, the ASX trades and the franking statement; a second, fresh user then
 * restores it and the headline balances are read back, which is what proves the
 * file loads.
 *
 * Set GOLDEN_LEDGER_BACKUP_OUT to a path to write the file there.
 */

const PASSWORD = "TestPassword123!";
const ROLE_FIELDS: Record<string, string> = {
  employer: "employerCategoryId",
  salarySacrifice: "salarySacrificeCategoryId",
  personalConcessional: "personalConcessionalCategoryId",
  nonConcessional: "nonConcessionalCategoryId",
  fees: "feesCategoryId",
  insurance: "insuranceCategoryId",
  tax: "taxCategoryId",
};

const HOUSEHOLD_TABLES = [
  "action_history",
  "investment_tax_statements",
  "holdings",
  "investment_transaction_charges",
  "investment_transactions",
  "securities",
  "scheduled_transaction_overrides",
  "scheduled_transaction_splits",
  "scheduled_transactions",
  "superannuation_funds",
  "superannuation_settings",
  "exchange_rates",
  "transaction_splits",
  "transactions",
  "accounts",
  "categories",
  "household_members",
  "payees",
  "monthly_account_balances",
  "users",
];

describe("golden ledger: the household as a backup file (integration)", () => {
  jest.setTimeout(240000);

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let userId: string;

  const asUser = <T>(fn: () => Promise<T>) => withUserContext(userId, fn);

  beforeAll(async () => {
    // The auth module the backup module imports derives its keys from these;
    // random per run, since nothing outside this process reads them.
    process.env.JWT_SECRET ??= randomBytes(32).toString("hex");
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("hex");
    module = await createIntegrationModule([
      AccountsModule,
      BackupModule,
      CurrenciesModule,
      HouseholdMembersModule,
      InvestmentTaxStatementsModule,
      ScheduledTransactionsModule,
      SecuritiesModule,
      SuperannuationModule,
      TransactionsModule,
    ]);
    db = module.get(DataSource);
    transactions = module.get(TransactionsService);
  });

  afterAll(async () => {
    await settlePendingPriceWrites();
    await module?.close();
  });

  async function buildHousehold(): Promise<Record<string, LoadedLedger>> {
    const out: Record<string, LoadedLedger> = {};
    // Banking creates the user and its preferences.
    const banking = readFixture<LedgerFile>("ledger.json");
    out.banking = await loadLedger(db, transactions, banking);
    userId = out.banking.userId;
    await db
      .getRepository("UserPreference")
      .update({ userId }, { financialYearStartMonth: 7 } as never);

    // The home loan, three offsets and two paid installments.
    const loan = readFixture<LedgerFile>("ledger-loan.json");
    const expectedLoan = readFixture<{
      installments: { date: string; interest: number; principal: number }[];
    }>("expected-loan.json");
    out.loan = await loadLedger(db, transactions, loan, { userId });
    for (const i of expectedLoan.installments) {
      for (const [key, amount, transferTo] of [
        [`principal-${i.date}`, i.principal, "loan"],
        [`interest-${i.date}`, i.interest, undefined],
      ] as const) {
        await enterTransaction(
          db,
          transactions,
          out.loan,
          {
            key,
            date: i.date,
            account: "offsetB",
            amount: -amount,
            status: "CLEARED",
            ...(transferTo ? { transferTo } : {}),
          },
          "AUD",
        );
      }
    }

    // Super for Alex and Sam.
    const sup = readFixture<LedgerFile>("ledger-super.json");
    const settings = (
      sup as unknown as {
        superSettings: { concessionalCap: number; nonConcessionalCap: number };
      }
    ).superSettings;
    out.super = await loadLedger(db, transactions, sup, {
      userId,
      beforeTransactions: async (l) => {
        await asUser(async () => {
          for (const person of sup.people ?? []) {
            const view = await module
              .get(HouseholdMembersService)
              .create(userId, { name: person.name } as never);
            l.personIds.set(person.key, view.id);
          }
          for (const a of sup.accounts.filter((x) => x.owner)) {
            await db.getRepository(Account).update(l.accountIds.get(a.key)!, {
              householdMemberId: l.personIds.get(a.owner!)!,
            });
          }
          const superService = module.get(SuperannuationService);
          for (const a of sup.accounts.filter((x) => x.superFund)) {
            await superService.upsertFund(userId, l.accountIds.get(a.key)!, {
              preservationDate: null,
            } as never);
          }
          const roles: Record<string, string | null> = {};
          for (const field of Object.values(ROLE_FIELDS)) roles[field] = null;
          for (const c of sup.categories ?? []) {
            if (c.superRole) {
              roles[ROLE_FIELDS[c.superRole]] = l.categoryIds.get(c.key)!;
            }
          }
          await superService.updateSettings(userId, {
            concessionalCap: settings.concessionalCap,
            nonConcessionalCap: settings.nonConcessionalCap,
            currencyCode: "AUD",
            ...roles,
          } as never);
        });
      },
    });

    // The USD account, with its stored rates.
    const usd = readFixture<
      LedgerFile & {
        rates: { date: string; from: string; to: string; rate: number }[];
      }
    >("ledger-usd.json");
    out.usd = await loadLedger(db, transactions, usd, {
      userId,
      beforeTransactions: async () => {
        for (const r of usd.rates) {
          await db.getRepository(ExchangeRate).save({
            fromCurrency: r.from,
            toCurrency: r.to,
            rate: r.rate,
            rateDate: r.date as never,
            source: "golden-ledger",
          });
        }
      },
    });

    // The scheduled rent on the banking Everyday account.
    const bills = readFixture<{
      bill: {
        name: string;
        amount: number;
        frequency: string;
        startDate: string;
        nextDueDate: string;
      };
      override: { originalDate: string; overrideDate: string; amount: number };
    }>("ledger-bills.json");
    await asUser(async () => {
      const scheduled = module.get(ScheduledTransactionsService);
      const rent = await scheduled.create(userId, {
        accountId: out.banking.accountIds.get("everyday")!,
        name: bills.bill.name,
        amount: -bills.bill.amount,
        currencyCode: "AUD",
        frequency: bills.bill.frequency,
        startDate: bills.bill.startDate,
        nextDueDate: bills.bill.nextDueDate,
        isActive: true,
        autoPost: false,
      } as never);
      await scheduled.createOverride(userId, rent.id, {
        originalDate: bills.override.originalDate,
        overrideDate: bills.override.overrideDate,
        amount: -bills.override.amount,
      } as never);
    });

    // ASX trades and the yearly franking statement.
    const trades = readFixture<{
      accounts: { opening: number }[];
      security: { symbol: string; name: string; currency: string };
      trades: {
        key: string;
        date: string;
        action: string;
        quantity?: number;
        price?: number;
        commission?: number;
        netDeposited?: number;
      }[];
    }>("ledger-trades.json");
    const cash = await createTestAccount(db, userId, {
      name: "Brokerage cash",
      currencyCode: "AUD",
      openingBalance: trades.accounts[0].opening,
      currentBalance: trades.accounts[0].opening,
    });
    await db.manager.update(Account, cash.id, {
      accountType: AccountType.INVESTMENT,
      accountSubType: AccountSubType.INVESTMENT_CASH,
    });
    const brokerage = await createTestAccount(db, userId, {
      name: "Brokerage",
      currencyCode: "AUD",
      openingBalance: 0,
      currentBalance: 0,
    });
    await db.manager.update(Account, brokerage.id, {
      accountType: AccountType.INVESTMENT,
      accountSubType: AccountSubType.INVESTMENT_BROKERAGE,
      linkedAccountId: cash.id,
    });
    const security = await asUser(() =>
      module.get(SecuritiesService).create(userId, {
        symbol: trades.security.symbol,
        name: trades.security.name,
        securityType: "STOCK" as never,
        currencyCode: trades.security.currency,
      } as never),
    );
    for (const t of trades.trades) {
      await asUser(() =>
        module.get(InvestmentTransactionsService).create(userId, {
          accountId: brokerage.id,
          action: t.action as InvestmentAction,
          transactionDate: t.date,
          securityId: security.id,
          quantity: t.quantity,
          price: t.price,
          commission: t.commission,
          ...(t.netDeposited !== undefined
            ? { totalAmount: t.netDeposited }
            : {}),
        } as never),
      );
    }
    await asUser(() =>
      module.get(InvestmentTaxStatementsService).create(userId, {
        accountId: brokerage.id,
        securityId: security.id,
        financialYear: 2026,
        nonPrimaryProductionIncome: 35,
        frankedDistributions: 155,
        frankingCredits: 66.43,
      } as never),
    );
    return out;
  }

  const balances = (id: string) =>
    withUserContext(id, async () => {
      const accounts = await module.get(AccountsService).findAll(id, true);
      return Object.fromEntries(
        accounts
          .map((a) => [a.name, Number(a.currentBalance)] as const)
          .sort(([x], [y]) => x.localeCompare(y)),
      );
    });

  it("exports the household, and a fresh user restores it with every balance intact", async () => {
    await cleanTables(db, HOUSEHOLD_TABLES);
    await buildHousehold();
    const before = await balances(userId);

    const backup = module.get(BackupService, { strict: false });
    const { buffer } = await withUserContext(userId, () =>
      backup.exportToBuffer(userId),
    );
    expect(buffer.length).toBeGreaterThan(1000);

    const out = process.env.GOLDEN_LEDGER_BACKUP_OUT;
    if (out) {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, buffer);
    }

    const fresh = await createTestUserDirect(db);
    const result = await withUserContext(fresh.id, () =>
      backup.restoreData(fresh.id, {
        compressedData: buffer,
        password: PASSWORD,
      }),
    );
    expect(result.message).toContain("restored");
    expect(await balances(fresh.id)).toEqual(before);
  });

  it("the backup file shipped with the app still restores to the household's balances", async () => {
    await cleanTables(db, HOUSEHOLD_TABLES);
    await buildHousehold();
    const before = await balances(userId);

    // The file the installer carries, for the Backup & Restore page's
    // "Restore the golden ledger" link. It must be regenerated (with
    // GOLDEN_LEDGER_BACKUP_OUT on the test above) whenever the ledger or the
    // backup format changes; a stale file fails here.
    const shipped = fs.readFileSync(
      path.join(
        __dirname,
        "..",
        "..",
        "..",
        "frontend",
        "public",
        "regression",
        "golden-ledger-backup.json.gz",
      ),
    );
    const backup = module.get(BackupService, { strict: false });
    const fresh = await createTestUserDirect(db);
    const result = await withUserContext(fresh.id, () =>
      backup.restoreData(fresh.id, {
        compressedData: shipped,
        password: PASSWORD,
      }),
    );
    expect(result.message).toContain("restored");
    expect(await balances(fresh.id)).toEqual(before);
  });
});
