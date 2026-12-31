import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";

import { withUserContext } from "@/common/db/with-context";
import { SuggestionsModule } from "@/suggestions/suggestions.module";
import { SuggestionsService } from "@/suggestions/suggestions.service";
import { todayYMD } from "@/common/date-utils";
import { addMonthsClamped } from "@/common/recurrence";

import {
  cleanTables,
  createEnforcedIntegrationModule,
  createTestUserDirect,
  EnforcedIntegrationHarness,
} from "../helpers/integration-setup";

/**
 * The suggestion queries against real PostgreSQL with RLS enforced: what they
 * read, that a dismissal hides a suggestion for three years and can be undone,
 * and that another user sees none of it.
 */
describe("suggestions (integration)", () => {
  jest.setTimeout(180000);

  let harness: EnforcedIntegrationHarness;
  let module: TestingModule;
  let db: DataSource;
  let service: SuggestionsService;
  let userId: string;

  const asUser = <T>(id: string, fn: () => Promise<T>) =>
    withUserContext(id, fn);

  beforeAll(async () => {
    harness = await createEnforcedIntegrationModule([SuggestionsModule]);
    module = harness.module;
    db = harness.owner;
    service = module.get(SuggestionsService);
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "suggestion_dismissals",
      "transactions",
      "accounts",
      "categories",
      "users",
    ]);
    userId = (await createTestUserDirect(db)).id;
  });

  async function seedMonthlyBill(): Promise<void> {
    const [account] = await db.query(
      `INSERT INTO accounts (user_id, name, account_type, currency_code)
       VALUES ($1, 'Everyday', 'CHEQUING', 'AUD') RETURNING id`,
      [userId],
    );
    for (const back of [3, 2, 1]) {
      await db.query(
        `INSERT INTO transactions (user_id, account_id, transaction_date, amount, currency_code, payee_name)
         VALUES ($1, $2, $3, -15.99, 'AUD', 'Netflix')`,
        [userId, account.id, addMonthsClamped(todayYMD(), -back)],
      );
    }
  }

  it("suggests, dismisses for three years and restores", async () => {
    await seedMonthlyBill();
    const first = await asUser(userId, () => service.getBills(userId));
    expect(first.suggestions).toHaveLength(1);
    expect(first.suggestions[0]).toMatchObject({
      frequency: "MONTHLY",
      amount: -15.99,
    });

    await asUser(userId, () =>
      service.dismiss(userId, "bill", first.suggestions[0].key),
    );
    const hidden = await asUser(userId, () => service.getBills(userId));
    expect(hidden.suggestions).toEqual([]);
    expect(hidden.dismissed).toHaveLength(1);
    const [dismissal] = hidden.dismissed;
    const years =
      new Date(dismissal.expiresAt).getFullYear() -
      new Date(dismissal.dismissedAt).getFullYear();
    expect(years).toBe(3);

    await asUser(userId, () => service.restore(userId, dismissal.id));
    const back = await asUser(userId, () => service.getBills(userId));
    expect(back.suggestions).toHaveLength(1);
  });

  it("offers an expired dismissal again and drops it", async () => {
    await seedMonthlyBill();
    const { suggestions } = await asUser(userId, () =>
      service.getBills(userId),
    );
    await asUser(userId, () =>
      service.dismiss(userId, "bill", suggestions[0].key),
    );
    await db.query(
      "UPDATE suggestion_dismissals SET expires_at = NOW() - interval '1 day'",
    );
    const after = await asUser(userId, () => service.getBills(userId));
    expect(after.suggestions).toHaveLength(1);
    expect(after.dismissed).toEqual([]);
  });

  it("runs the rules query and shows another user nothing", async () => {
    await seedMonthlyBill();
    await asUser(userId, () => service.getRules(userId));
    const other = (await createTestUserDirect(db)).id;
    const theirs = await asUser(other, () => service.getBills(other));
    expect(theirs.suggestions).toEqual([]);
    await expect(
      asUser(other, () => service.dismiss(other, "bill", "bill|nope")),
    ).rejects.toThrow();
  });
});
