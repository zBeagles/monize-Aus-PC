import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { Account } from "@/accounts/entities/account.entity";
import { withUserContext } from "@/common/db/with-context";
import type { SaveSuperTransactionDto } from "@/superannuation/dto/superannuation.dto";
import { SuperTransactionService } from "@/superannuation/super-transaction.service";
import { SuperannuationModule } from "@/superannuation/superannuation.module";
import { SuperannuationService } from "@/superannuation/superannuation.service";
import { User } from "@/users/entities/user.entity";
import { TransactionsModule } from "@/transactions/transactions.module";
import {
  cleanTables,
  createIntegrationModule,
} from "../helpers/integration-setup";
import { createTestUser } from "../helpers/test-factories";

/** The fund form end to end (docs/specs/superannuation.md 5g). */
describe("super fund transactions (integration)", () => {
  jest.setTimeout(120000);
  let module: TestingModule;
  let db: DataSource;
  let rows: SuperTransactionService;
  let funds: SuperannuationService;
  let userId: string;
  let accountId: string;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      SuperannuationModule,
      TransactionsModule,
    ]);
    db = module.get(DataSource);
    rows = module.get(SuperTransactionService);
    funds = module.get(SuperannuationService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "transactions",
      "superannuation_funds",
      "superannuation_settings",
      "accounts",
      "categories",
      "monthly_account_balances",
      "users",
    ]);
    userId = (await createTestUser(db.getRepository(User))).id;
    accountId = await withUserContext(userId, async () => {
      const account = (await module.get(AccountsService).create(userId, {
        name: "Example Super",
        accountType: "INVESTMENT",
        currencyCode: "AUD",
        openingBalance: 1000,
      } as never)) as Account;
      await funds.upsertFund(userId, account.id, {
        trackingMethod: "balance",
      } as never);
      return account.id;
    });
  });

  const save = (dto: Partial<SaveSuperTransactionDto>, id?: string) =>
    withUserContext(userId, () => {
      const full = { date: "2026-06-30", ...dto } as SaveSuperTransactionDto;
      return id
        ? rows.update(userId, accountId, id, full)
        : rows.create(userId, accountId, full);
    });
  const ledger = (): Promise<
    { amount: string; category: string | null; description: string | null }[]
  > =>
    db.query(
      `SELECT t.amount, c.name AS category, t.description
         FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
        WHERE t.user_id = $1 ORDER BY t.amount`,
      [userId],
    );
  const balance = async () =>
    Number(
      (await db.getRepository(Account).findOneByOrFail({ id: accountId }))
        .currentBalance,
    );

  it("signs and files each kind, creating each category once", async () => {
    await save({ type: "employer", amount: 200 });
    await save({ type: "tax", amount: 30 });
    await save({ type: "fees", amount: 5 });
    await save({ type: "fees", amount: 6 });
    await save({ type: "earnings", amount: 41 });
    const written = await ledger();
    expect(written.map((r) => [Number(r.amount), r.category])).toEqual([
      [-30, "Super: contributions tax"],
      [-6, "Super: fees"],
      [-5, "Super: fees"],
      [41, "Super investment earnings"],
      [200, "Super: employer (SG)"],
    ]);
    expect(await balance()).toBe(1200);

    const [settings, [fund], summary] = await withUserContext(userId, () =>
      Promise.all([
        funds.getSettings(userId),
        funds.listFunds(userId),
        funds.summary(userId, 2026),
      ]),
    );
    expect(settings.feesCategoryId).not.toBeNull();
    expect(settings.insuranceCategoryId).toBeNull();
    expect(fund.earningsCategoryId).not.toBeNull();
    expect(summary.funds[0].amounts).toMatchObject({
      employer: 200,
      tax: 30,
      fees: 11,
    });
    expect(summary.funds[0].balances?.earnings).toBe(41);
  });

  it("changes a row's kind, amount and text, and moves the balance by the difference", async () => {
    const { transactionId } = await save({
      type: "fees",
      amount: 5,
      description: "June",
    });
    await save({ type: "other", direction: "in", amount: 8 }, transactionId);
    expect(await ledger()).toEqual([
      expect.objectContaining({ category: null, description: null }),
    ]);
    expect(await balance()).toBe(1008);
  });

  it("refuses an account that is not a fund, leaving nothing behind", async () => {
    await withUserContext(userId, () => funds.removeFund(userId, accountId));
    await expect(save({ type: "fees", amount: 5 })).rejects.toThrow();
    expect(await ledger()).toEqual([]);
    const [{ n }] = await db.query(
      `SELECT COUNT(*)::int AS n FROM categories WHERE user_id = $1 AND name LIKE 'Super%'`,
      [userId],
    );
    expect(n).toBe(0);
  });
});
