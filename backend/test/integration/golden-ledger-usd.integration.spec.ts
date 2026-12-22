import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { ACCOUNT_BALANCES_AS_OF_DATES_SQL } from "@/common/ledger-balance.sql";
import { CurrenciesModule } from "@/currencies/currencies.module";
import { ExchangeRate } from "@/currencies/entities/exchange-rate.entity";
import { ExchangeRateService } from "@/currencies/exchange-rate.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { withScopedDb } from "@/common/db/scoped-db";
import { withUserContext } from "@/common/db/with-context";
import { roundMoney } from "@/common/round.util";
import {
  createIntegrationModule,
  cleanTables,
} from "../helpers/integration-setup";
import {
  loadLedger,
  readFixture,
  type LedgerFile,
  type LedgerTransaction,
  type LoadedLedger,
} from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 6 (USD account and stored rates): a foreign balance
 * valued at the stored rate for its date, a rate too old to stand for a date
 * reading unknown (never 1), and a foreign-currency entry on a card with a fee,
 * against the answer sheet worked by hand (INV-FX-001, INV-FX-002).
 *
 * The sheet's net-worth line (a missing NZD rate withholding the total) is not
 * asserted: net worth is valued as of today, so its figures move with the date
 * this suite runs on, and the sheet's 4,850.00 leaves out the travel card's
 * 157.59. Both are recorded in DERIVATIONS.md for review.
 */

interface UsdFile extends LedgerFile {
  rates: { date: string; from: string; to: string; rate: number }[];
}

interface Expected {
  usdBalance: Record<string, number>;
  rateUsed: Record<string, number | null>;
  usdInAud: Record<string, number | null>;
  foreignEntry: {
    originalAmount: number;
    rate: number;
    base: number;
    fee: number;
    amount: number;
  };
}

describe("golden ledger, slice 6: USD account (integration)", () => {
  jest.setTimeout(120000);

  const ledger = readFixture<UsdFile>("ledger-usd.json");
  const expected = readFixture<Expected>("expected-usd.json");

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let loaded: LoadedLedger;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      CurrenciesModule,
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
      "exchange_rates",
      "monthly_account_balances",
      "users",
    ]);
    loaded = await loadLedger(db, transactions, ledger, {
      beforeTransactions: async () => {
        for (const r of ledger.rates) {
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
  });

  const rateOn = (date: string) =>
    withUserContext(loaded.userId, () =>
      module
        .get(ExchangeRateService)
        .getRateForDate("USD", "AUD", date, { fetchMissing: false }),
    );

  const usdBalanceOn = (date: string) =>
    withUserContext(loaded.userId, () =>
      withScopedDb(db, async (m) => {
        const rows: { as_of: string; balance: string | null }[] = await m.query(
          ACCOUNT_BALANCES_AS_OF_DATES_SQL,
          [loaded.accountIds.get("usd")!, loaded.userId, [date]],
        );
        return Number(rows.find((r) => r.as_of === date)?.balance);
      }),
    );

  it.each(Object.keys(expected.usdBalance))(
    "the US Dollar account held the sheet's balance on %s",
    async (date) => {
      expect({ date, balance: await usdBalanceOn(date) }).toEqual({
        date,
        balance: expected.usdBalance[date],
      });
    },
  );

  it.each(Object.keys(expected.rateUsed))(
    "the rate standing for %s is the sheet's, or unknown, never 1",
    async (date) => {
      expect({ date, rate: await rateOn(date) }).toEqual({
        date,
        rate: expected.rateUsed[date],
      });
    },
  );

  it.each(Object.keys(expected.usdInAud))(
    "the US Dollar balance in AUD on %s is the sheet's, or unknown",
    async (date) => {
      const rate = await rateOn(date);
      const balanceDate = date === "2026-06-25" ? date : "2026-07-15";
      const balance = (await usdBalanceOn(balanceDate))!;
      expect({
        date,
        aud: rate === null ? null : roundMoney(balance * rate, 2),
      }).toEqual({ date, aud: expected.usdInAud[date] });
    },
  );

  it("a USD 100 card entry at 1.53 with a 3% fee posts 157.59 against the card", async () => {
    const want = expected.foreignEntry;
    const row = ledger.transactions!.find(
      (t: LedgerTransaction) => t.key === "f1",
    )!;
    expect(row.originalAmount).toBe(want.originalAmount);
    const card = await withUserContext(loaded.userId, () =>
      module
        .get(AccountsService)
        .findOne(loaded.userId, loaded.accountIds.get("card")!),
    );
    expect(Number(card.currentBalance)).toBe(want.amount);
  });
});
