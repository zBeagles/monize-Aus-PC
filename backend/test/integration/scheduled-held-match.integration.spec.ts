import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { settlePendingHistoryWrites } from "@/action-history/action-history.service";
import { withUserContext } from "@/common/db/with-context";
import { ScheduledTransactionMatchService } from "@/scheduled-transactions/scheduled-transaction-match.service";
import { ScheduledTransactionsModule } from "@/scheduled-transactions/scheduled-transactions.module";
import { ScheduledTransactionsService } from "@/scheduled-transactions/scheduled-transactions.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";

/** A match on an unreconciled row holds the occurrence until reconciled. */
describe("Held bill matches (integration)", () => {
  jest.setTimeout(90000);

  let module: TestingModule;
  let db: DataSource;
  let scheduled: ScheduledTransactionsService;
  let matches: ScheduledTransactionMatchService;
  let userId: string;
  let billId: string;
  let txId: string;

  const asUser = <T>(fn: () => Promise<T>) => withUserContext(userId, fn);

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      TransactionsModule,
      ScheduledTransactionsModule,
    ]);
    db = module.get(DataSource);
    scheduled = module.get(ScheduledTransactionsService);
    matches = module.get(ScheduledTransactionMatchService);
  });

  afterAll(async () => {
    await settlePendingHistoryWrites();
    await module.close();
  });

  beforeEach(async () => {
    await settlePendingHistoryWrites();
    await cleanTables(db, [
      "action_history",
      "scheduled_transaction_postings",
      "scheduled_transactions",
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
    const accountId = (
      await createTestAccount(db, userId, {
        name: "Everyday",
        openingBalance: 1000,
        currentBalance: 955,
      })
    ).id;
    const categoryId = (
      await db.query(
        `INSERT INTO categories (user_id, name, category_type)
         VALUES ($1, 'Water', 'expense') RETURNING id`,
        [userId],
      )
    )[0].id as string;
    billId = (
      await db.query(
        `INSERT INTO scheduled_transactions
           (user_id, account_id, name, payee_name, category_id, amount,
            currency_code, frequency, next_due_date, start_date, description)
         VALUES ($1, $2, 'Water', 'Water Co', $3, -45, 'USD', 'MONTHLY',
                 '2026-03-15', '2026-03-15', 'Quarterly water') RETURNING id`,
        [userId, accountId, categoryId],
      )
    )[0].id;
    txId = (
      await db.query(
        `INSERT INTO transactions
           (user_id, account_id, transaction_date, amount, currency_code)
         VALUES ($1, $2, '2026-03-16', -45, 'USD') RETURNING id`,
        [userId, accountId],
      )
    )[0].id;
  });

  const bill = async () =>
    (
      await db.query(
        `SELECT next_due_date::text AS due FROM scheduled_transactions
          WHERE id = $1`,
        [billId],
      )
    )[0];
  const claims = () =>
    db.query(
      `SELECT pending, transaction_id FROM scheduled_transaction_postings`,
    );
  const take = () =>
    asUser(() =>
      matches.match(userId, txId, {
        scheduledTransactionId: billId,
        originalDate: "2026-03-15",
      }),
    );

  it("holds the occurrence, copies the bill's details, and pays on reconcile", async () => {
    await expect(take()).resolves.toEqual({ held: true });

    expect((await bill()).due).toBe("2026-03-15");
    expect(await claims()).toEqual([{ pending: true, transaction_id: txId }]);
    const [tx] = await db.query(
      `SELECT payee_name, description, amount::numeric AS amount
         FROM transactions WHERE id = $1`,
      [txId],
    );
    expect(tx.payee_name).toBe("Water Co");
    expect(tx.description).toBe("Quarterly water");
    expect(Number(tx.amount)).toBe(-45);
    const due = await asUser(() => scheduled.findDue(userId));
    expect(due).toEqual([]);

    await db.query(
      `UPDATE transactions SET status = 'RECONCILED' WHERE id = $1`,
      [txId],
    );
    await asUser(() => matches.finalise(userId));

    expect((await bill()).due).toBe("2026-04-15");
    expect(await claims()).toEqual([{ pending: false, transaction_id: txId }]);
    const [{ count }] = await db.query(
      `SELECT count(*)::int AS count FROM transactions`,
    );
    expect(count).toBe(1);
  });

  it("releases a hold on unmatch and drops it when the row is voided", async () => {
    await take();
    await asUser(() => matches.unmatch(userId, txId));
    expect(await claims()).toEqual([]);

    await take();
    await db.query(`UPDATE transactions SET status = 'VOID' WHERE id = $1`, [
      txId,
    ]);
    await asUser(() => matches.finalise(userId));
    expect(await claims()).toEqual([]);
    expect((await bill()).due).toBe("2026-03-15");
  });
});
