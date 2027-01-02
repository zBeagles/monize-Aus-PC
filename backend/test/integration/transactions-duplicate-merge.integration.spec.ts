import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { settlePendingHistoryWrites } from "@/action-history/action-history.service";
import { withUserContext } from "@/common/db/with-context";
import { DuplicateMergeService } from "@/transactions/duplicate-merge.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";

describe("Duplicate merge (integration)", () => {
  jest.setTimeout(90000);

  let module: TestingModule;
  let db: DataSource;
  let duplicates: DuplicateMergeService;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      TransactionsModule,
    ]);
    db = module.get(DataSource);
    duplicates = module.get(DuplicateMergeService);
  });

  afterAll(async () => {
    await settlePendingHistoryWrites();
    await module.close();
  });

  it("keeps the row, fills its blanks and deletes the ticked lines", async () => {
    await cleanTables(db, [
      "action_history",
      "scheduled_transaction_postings",
      "scheduled_transactions",
      "transactions",
      "accounts",
      "users",
    ]);
    await db.query(
      `INSERT INTO currencies (code, name, symbol, decimal_places)
       VALUES ('USD', 'US Dollar', '$', 2) ON CONFLICT DO NOTHING`,
    );
    const userId = (await createTestUserDirect(db)).id;
    const accountId = (
      await createTestAccount(db, userId, {
        name: "Everyday",
        openingBalance: 1000,
        currentBalance: 865,
      })
    ).id;
    const add = async (date: string, status: string, payee: string | null) =>
      (
        await db.query(
          `INSERT INTO transactions (user_id, account_id, transaction_date,
             amount, currency_code, status, payee_name)
           VALUES ($1, $2, $3, -45, 'USD', $4, $5) RETURNING id`,
          [userId, accountId, date, status, payee],
        )
      )[0].id as string;
    const kept = await add("2026-03-10", "UNRECONCILED", null);
    const copy = await add("2026-03-12", "UNRECONCILED", "Water Co");
    await add("2026-03-11", "RECONCILED", "Water Co");
    await add("2026-03-20", "UNRECONCILED", "Water Co");
    const [{ id: billId }] = await db.query(
      `INSERT INTO scheduled_transactions (user_id, account_id, name, amount,
         currency_code, frequency, next_due_date, start_date)
       VALUES ($1, $2, 'Water', -45, 'USD', 'MONTHLY', '2026-03-12',
         '2026-03-12') RETURNING id`,
      [userId, accountId],
    );
    await db.query(
      `INSERT INTO scheduled_transaction_postings
         (scheduled_transaction_id, original_due_date, posted_date,
          transaction_id, pending)
       VALUES ($1, '2026-03-12', '2026-03-12', $2, true)`,
      [billId, copy],
    );

    await withUserContext(userId, async () => {
      const found = await duplicates.candidates(userId, kept);
      expect(found.map((row) => row.id)).toEqual([copy]);
      // One stale id refuses the lot, with nothing written.
      await expect(
        duplicates.merge(userId, kept, [copy, billId]),
      ).rejects.toThrow("can no longer be merged");
      await expect(duplicates.merge(userId, kept, [copy])).resolves.toEqual({
        merged: 1,
      });
    });

    const [row] = await db.query(
      `SELECT payee_name FROM transactions WHERE id = $1`,
      [kept],
    );
    expect(row.payee_name).toBe("Water Co");
    const claims = await db.query(
      `SELECT transaction_id FROM scheduled_transaction_postings`,
    );
    expect(claims).toEqual([{ transaction_id: kept }]);
    const [{ current_balance }] = await db.query(
      `SELECT current_balance FROM accounts WHERE id = $1`,
      [accountId],
    );
    expect(Number(current_balance)).toBe(910);
    const [{ count }] = await db.query(
      `SELECT count(*)::int AS count FROM transactions`,
    );
    expect(count).toBe(3);
  });
});
