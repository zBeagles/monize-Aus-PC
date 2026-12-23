import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { AccountType } from "@/accounts/entities/account.entity";
import { DataQualityReportsService } from "@/built-in-reports/data-quality-reports.service";
import { ReportCurrencyService } from "@/built-in-reports/report-currency.service";
import { withUserContext } from "@/common/db/with-context";
import { NetWorthService } from "@/net-worth/net-worth.service";
import { SplitKind } from "@/transactions/entities/split-kind.enum";
import { TransactionSplit } from "@/transactions/entities/transaction-split.entity";
import {
  Transaction,
  TransactionStatus,
} from "@/transactions/entities/transaction.entity";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";

/**
 * The SQL behind a loan's stated start date, a chosen close date and the
 * unbalanced-splits report, against a real PostgreSQL database: the unit specs
 * mock `manager.query`, so they never run it.
 */
describe("account history and split checks (integration)", () => {
  jest.setTimeout(60000);

  let module: TestingModule;
  let db: DataSource;
  let accounts: AccountsService;
  let netWorth: NetWorthService;
  let userId: string;

  beforeAll(async () => {
    module = await createIntegrationModule([AccountsModule]);
    db = module.get(DataSource);
    accounts = module.get(AccountsService);
    netWorth = module.get(NetWorthService, { strict: false });
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "monthly_account_balances",
      "transaction_splits",
      "transactions",
      "accounts",
      "users",
    ]);
    userId = (await createTestUserDirect(db)).id;
  });

  const addTransaction = (
    accountId: string,
    transactionDate: string,
    amount: number,
    extra: Partial<Transaction> = {},
  ) =>
    db.manager.save(
      db.manager.create(Transaction, {
        userId,
        accountId,
        transactionDate,
        amount,
        currencyCode: "USD",
        ...extra,
      } as Partial<Transaction>),
    );

  describe("a loan's stated start date", () => {
    it("carries the debt from the month it was drawn, not from the first repayment", async () => {
      const loan = await createTestAccount(db, userId, {
        accountType: AccountType.LOAN,
        openingBalance: -250000,
        currentBalance: -249000,
        dateAcquired: "2023-06-15",
      } as any);
      await addTransaction(loan.id, "2023-09-01", 1000);

      await withUserContext(userId, () =>
        netWorth.recalculateAccount(userId, loan.id),
      );

      const rows: { month: string; balance: string }[] = await db.query(
        `SELECT TO_CHAR(month, 'YYYY-MM') AS month, balance
           FROM monthly_account_balances
          WHERE account_id = $1 AND month < '2023-10-01' ORDER BY month`,
        [loan.id],
      );
      expect(rows.map((r) => [r.month, Number(r.balance)])).toEqual([
        ["2023-06", -250000],
        ["2023-07", -250000],
        ["2023-08", -250000],
        ["2023-09", -249000],
      ]);
    });
  });

  describe("a chosen close date", () => {
    it("is bounded by the last non-void transaction", async () => {
      const account = await createTestAccount(db, userId, {
        openingBalance: 0,
        currentBalance: 0,
      });
      await addTransaction(account.id, "2024-06-30", 10);
      await addTransaction(account.id, "2024-08-01", 99, {
        status: TransactionStatus.VOID,
      });

      const closeOn = (day: string) =>
        withUserContext(userId, () => accounts.close(userId, account.id, day));
      const stored = async () =>
        (
          await db.query(
            `SELECT is_closed, TO_CHAR(closed_date, 'YYYY-MM-DD') AS day
               FROM accounts WHERE id = $1`,
            [account.id],
          )
        )[0];

      await expect(closeOn("2024-06-29")).rejects.toThrow("2024-06-30");
      expect(await stored()).toEqual({ is_closed: false, day: null });

      await closeOn("2024-06-30");
      expect(await stored()).toEqual({ is_closed: true, day: "2024-06-30" });
    });
  });

  describe("unbalanced splits", () => {
    const addSplit = async (
      accountId: string,
      date: string,
      amount: number,
      lines: number[],
      extra: Partial<Transaction> = {},
    ) => {
      const parent = await addTransaction(accountId, date, amount, {
        isSplit: true,
        ...extra,
      });
      for (const line of lines) {
        await db.manager.save(
          db.manager.create(TransactionSplit, {
            transactionId: parent.id,
            kind: SplitKind.CATEGORY,
            amount: line,
          }),
        );
      }
      return parent;
    };

    it("lists only the user's live splits whose lines miss the amount, newest first", async () => {
      const mine = await createTestAccount(db, userId);
      const older = await addSplit(mine.id, "2020-01-01", -100, [-60, -30]);
      const newer = await addSplit(mine.id, "2021-01-01", 50, [60, -5]);
      await addSplit(mine.id, "2021-02-01", -100, [-60, -40]);
      // Below the four places money is kept at: residue, not a mismatch.
      await addSplit(mine.id, "2021-03-01", -100, [-60, -39.99999]);
      await addSplit(mine.id, "2021-04-01", -100, [-1, -1], {
        status: TransactionStatus.VOID,
      });
      const stranger = await createTestUserDirect(db);
      const theirs = await createTestAccount(db, stranger.id);
      await addSplit(theirs.id, "2021-05-01", -100, [-1, -1], {
        userId: stranger.id,
      });

      const reports = new DataQualityReportsService(
        db,
        {} as ReportCurrencyService,
      );
      const read = (start?: string, limit?: number) =>
        withUserContext(userId, () =>
          reports.getUnbalancedSplits(userId, start, "2025-12-31", limit),
        );

      const all = await read();
      expect(all.totalCount).toBe(2);
      expect(
        all.transactions.map((t) => [
          t.id,
          t.transactionDate,
          t.amount,
          t.splitTotal,
          t.difference,
        ]),
      ).toEqual([
        [newer.id, "2021-01-01", 50, 55, -5],
        [older.id, "2020-01-01", -100, -90, -10],
      ]);

      const recent = await read("2020-06-01");
      expect(recent.transactions.map((t) => t.id)).toEqual([newer.id]);

      const limited = await read(undefined, 1);
      expect(limited.transactions).toHaveLength(1);
      expect(limited.totalCount).toBe(2);
    });
  });
});
