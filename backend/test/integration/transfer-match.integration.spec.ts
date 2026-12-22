import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransferMatchService } from "@/transactions/transfer-match.service";
import { Account } from "@/accounts/entities/account.entity";
import { Transaction } from "@/transactions/entities/transaction.entity";
import { withUserContext } from "@/common/db/with-context";
import {
  createIntegrationModule,
  cleanTables,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestAccount } from "../helpers/test-factories";

describe("TransferMatchService (integration)", () => {
  let module: TestingModule;
  let service: TransferMatchService;
  let dataSource: DataSource;
  let userId: string;
  let everyday: string;
  let savings: string;

  beforeAll(async () => {
    module = await createIntegrationModule([TransactionsModule]);
    service = module.get(TransferMatchService);
    dataSource = module.get(DataSource);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(dataSource, [
      "action_history",
      "transactions",
      "accounts",
      "users",
    ]);
    userId = (await createTestUserDirect(dataSource)).id;
    everyday = (
      await createTestAccount(dataSource, userId, {
        name: "Everyday",
        currentBalance: 100,
      })
    ).id;
    savings = (
      await createTestAccount(dataSource, userId, {
        name: "Savings",
        currentBalance: 200,
      })
    ).id;
  });

  const row = (accountId: string, amount: number, date: string) =>
    dataSource.manager.save(
      dataSource.manager.create(Transaction, {
        userId,
        accountId,
        transactionDate: date,
        amount,
        currencyCode: "USD",
      }),
    );

  it("suggests an opposite pair, links it and moves no balance", async () => {
    const out = await row(everyday, -50, "2026-01-10");
    const into = await row(savings, 50, "2026-01-12");
    await row(savings, 50, "2026-02-01");

    const matches = await withUserContext(userId, () =>
      service.findMatches(userId),
    );
    expect(matches.map((m) => [m.from.id, m.to.id])).toEqual([
      [out.id, into.id],
    ]);
    const filtered = await withUserContext(userId, () =>
      service.findMatches(userId, {
        transactionId: out.id,
        otherAccountId: savings,
      }),
    );
    expect(filtered).toHaveLength(1);

    const linked = await withUserContext(userId, () =>
      service.linkPair(userId, out.id, into.id),
    );
    expect(linked.fromTransaction.linkedTransactionId).toBe(into.id);
    expect(linked.toTransaction.linkedTransactionId).toBe(out.id);
    expect(linked.toTransaction.isTransfer).toBe(true);
    const accounts = await dataSource.manager.find(Account, {
      where: { userId },
      order: { name: "ASC" },
    });
    expect(accounts.map((a) => Number(a.currentBalance))).toEqual([100, 200]);

    await expect(
      withUserContext(userId, () => service.linkPair(userId, out.id, into.id)),
    ).rejects.toThrow();
  });
});
