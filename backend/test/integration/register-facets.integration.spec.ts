import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { TransactionsService } from "@/transactions/transactions.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import {
  createIntegrationModule,
  cleanTables,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { withUserContext } from "@/common/db/with-context";
import { settlePendingHistoryWrites } from "@/action-history/action-history.service";
import {
  createTestAccount,
  createTestCategory,
} from "../helpers/test-factories";

/**
 * What the register's pickers can still offer, against a real PostgreSQL: each
 * list honours every filter but its own, and "only:<id>" leaves a category's
 * sub-categories out.
 */
describe("register filter facets (integration)", () => {
  jest.setTimeout(60000);

  let module: TestingModule;
  let service: TransactionsService;
  let dataSource: DataSource;
  let userId: string;
  let cheque: string;
  let savings: string;
  let food: string;
  let dining: string;

  const listing = (filters: Record<string, unknown> = {}) => ({
    userId,
    includeInvestmentBrokerage: false,
    sortBy: "date" as const,
    sortDirection: "DESC" as const,
    jointAccountIds: [],
    ...filters,
  });
  const facets = (filters: Record<string, unknown> = {}) =>
    withUserContext(userId, () =>
      service.findRegisterFacets(listing(filters), listing(filters)),
    );

  beforeAll(async () => {
    module = await createIntegrationModule([TransactionsModule]);
    service = module.get(TransactionsService);
    dataSource = module.get(DataSource);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(dataSource, [
      "action_history",
      "transaction_splits",
      "transactions",
      "accounts",
      "categories",
      "payees",
      "users",
    ]);
    userId = (await createTestUserDirect(dataSource)).id;
    cheque = (await createTestAccount(dataSource, userId, { name: "Cheque" }))
      .id;
    savings = (await createTestAccount(dataSource, userId, { name: "Savings" }))
      .id;
    food = (await createTestCategory(dataSource, userId, { name: "Food" })).id;
    dining = (
      await createTestCategory(dataSource, userId, {
        name: "Dining",
        parentId: food,
      })
    ).id;
    await withUserContext(userId, async () => {
      const row = (accountId: string, amount: number, categoryId?: string) =>
        service.create(userId, {
          accountId,
          transactionDate: "2026-01-01",
          amount,
          currencyCode: "USD",
          categoryId,
        } as never);
      await row(cheque, -10, food);
      await row(cheque, -20, dining);
      await row(savings, -30);
    });
    await settlePendingHistoryWrites();
  });

  it("narrows the other lists but not the one being filtered", async () => {
    const found = await facets({ categoryIds: [dining] });

    expect(found.accountIds).toEqual([cheque]);
    expect(found.categoryIds.sort()).toEqual([food, dining].sort());
    expect(found.statuses).toEqual(["UNRECONCILED"]);
    expect(found.uncategorized).toBe(true);
    expect(found.transfer).toBe(false);
    expect(found.originalCurrencyCodes).toEqual([]);
  });

  it('matches a parent without its sub-categories with "only:"', async () => {
    const page = await withUserContext(userId, () =>
      service.findAll(userId, undefined, undefined, undefined, [
        `only:${food}`,
      ]),
    );

    expect(page.data.map((t) => Number(t.amount))).toEqual([-10]);
  });
});
