import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { withUserContext } from "@/common/db/with-context";
import { FireModule } from "@/fire/fire.module";
import { FireProgress } from "@/fire/entities/fire-progress.entity";
import { FireService } from "@/fire/fire.service";
import { FireTrackingService } from "@/fire/fire-tracking.service";
import { defaultFireInputs } from "@/fire/fire-defaults";
import {
  Transaction,
  TransactionStatus,
} from "@/transactions/entities/transaction.entity";
import { UserPreference } from "@/users/entities/user-preference.entity";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";
import {
  createTestAccount,
  createTestCategory,
} from "../helpers/test-factories";

/**
 * The FIRE planner's reads and writes over real rows: one progress row per
 * scenario per month is the unique index's claim, and what counts as spending
 * is the report's SQL.
 */
describe("FIRE tracking", () => {
  let module: TestingModule;
  let db: DataSource;
  let fire: FireService;
  let tracking: FireTrackingService;
  let userId: string;

  beforeAll(async () => {
    module = await createIntegrationModule([FireModule]);
    db = module.get(DataSource);
    fire = module.get(FireService);
    tracking = module.get(FireTrackingService);
  });
  afterAll(async () => {
    await module?.close();
  });
  beforeEach(async () => {
    await cleanTables(db, [
      "fire_progress",
      "fire_scenarios",
      "transactions",
      "accounts",
      "categories",
      "users",
    ]);
    userId = (await createTestUserDirect(db)).id;
    await db.manager.save(UserPreference, { userId, defaultCurrency: "AUD" });
  });

  it("keeps one row a month, updated in place, and goes with its scenario", async () => {
    await withUserContext(userId, async () => {
      const scenario = await fire.create(userId, {
        name: "Plan",
        inputs: defaultFireInputs() as never,
      });
      await tracking.recordProgress(userId);
      await db.query(
        `UPDATE fire_progress SET month = month - INTERVAL '1 month'`,
      );
      await tracking.recordProgress(userId);
      await fire.update(userId, scenario.id, {
        inputs: {
          ...defaultFireInputs(),
          annualExpenses: 5_000_000,
        } as never,
      });
      const report = await tracking.recordProgress(userId);

      expect(report.notRecorded).toEqual([]);
      const [{ points }] = report.scenarios;
      expect(points).toHaveLength(2);
      expect(points.map((p) => p.assumptionsChanged)).toEqual([false, true]);
      expect(points[0].fireYear).not.toBeNull();
      expect(points[1].fireYear).toBeNull();
      expect(points[1].month).toMatch(/^\d{4}-\d{2}$/);

      await fire.remove(userId, scenario.id);
    });
    expect(await db.getRepository(FireProgress).count()).toBe(0);
  });

  it("adds up whole months of spending and leaves transfers and voids out", async () => {
    const account = await createTestAccount(db, userId, {
      name: "Everyday",
      currencyCode: "AUD",
    });
    const groceries = await createTestCategory(db, userId, {
      name: "Groceries",
    });
    const now = new Date();
    const inMonth = (back: number, day: string) => {
      const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1),
      );
      return `${d.toISOString().slice(0, 7)}-${day}`;
    };
    const post = (
      amount: number,
      transactionDate: string,
      rest: Partial<Transaction> = {},
    ) =>
      db.manager.save(Transaction, {
        userId,
        accountId: account.id,
        categoryId: groceries.id,
        amount,
        currencyCode: "AUD",
        transactionDate,
        ...rest,
      });
    await post(-100, inMonth(2, "01"));
    await post(-50, inMonth(1, "15"));
    await post(-999, inMonth(0, "01"));
    await post(-777, inMonth(1, "16"), { status: TransactionStatus.VOID });
    await post(-888, inMonth(1, "17"), { isTransfer: true });

    const spending = await withUserContext(userId, () =>
      tracking.actualSpending(userId),
    );
    if (spending.window === null) throw new Error("expected a window");
    expect(spending.window.months).toBe(2);
    expect(spending.currency).toBe("AUD");
    expect(spending.categories).toEqual([
      { id: groceries.id, name: "Groceries", total: 150 },
    ]);
  });
});
