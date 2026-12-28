import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { CategoriesModule } from "@/categories/categories.module";
import { TransactionsModule } from "@/transactions/transactions.module";
import { CategoriesService } from "@/categories/categories.service";
import { DefaultCategoriesStartupService } from "@/categories/default-categories-startup.service";
import { ActionHistoryService } from "@/action-history/action-history.service";
import { Category } from "@/categories/entities/category.entity";
import { withUserContext } from "@/common/db/with-context";
import {
  createIntegrationModule,
  cleanTables,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestCategory } from "../helpers/test-factories";

// docs/specs/default-categories.md, against a real database.
describe("default categories (integration)", () => {
  let module: TestingModule;
  let dataSource: DataSource;
  let service: CategoriesService;
  let startup: DefaultCategoriesStartupService;
  let history: ActionHistoryService;

  beforeAll(async () => {
    module = await createIntegrationModule([
      CategoriesModule,
      TransactionsModule,
    ]);
    dataSource = module.get(DataSource);
    service = module.get(CategoriesService);
    startup = module.get(DefaultCategoriesStartupService);
    history = module.get(ActionHistoryService, { strict: false });
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(dataSource, [
      "action_history",
      "categories",
      "user_preferences",
      "users",
    ]);
  });

  const all = (userId: string) =>
    dataSource.manager.find(Category, { where: { userId } });

  it("adds the missing defaults once and adopts the person's own", async () => {
    const user = await createTestUserDirect(dataSource);
    const food = await createTestCategory(dataSource, user.id, {
      name: "food",
    });

    await startup.onApplicationBootstrap();
    const first = await all(user.id);
    await startup.onApplicationBootstrap();

    expect(await all(user.id)).toHaveLength(first.length);
    expect(first.find((c) => c.id === food.id)?.defaultKey).toBe("food");
    expect(
      first.filter((c) => c.name.toLowerCase() === "food" && !c.parentId),
    ).toHaveLength(1);
    expect(first.find((c) => c.name === "Interest Expense")?.taxExcluded).toBe(
      true,
    );
  });

  it("moves the insurance defaults under their new parents, once", async () => {
    const user = await createTestUserDirect(dataSource);
    const insurance = await createTestCategory(dataSource, user.id, {
      name: "Insurance",
    });
    const moved = async (name: string, key: string) => {
      const c = await createTestCategory(dataSource, user.id, {
        name,
        parentId: insurance.id,
      });
      await dataSource.manager.update(Category, c.id, { defaultKey: key });
      return c.id;
    };
    const auto = await moved("Automobile", "insurance.sub.automobile");
    const health = await moved("Health", "insurance.sub.health");

    await startup.onApplicationBootstrap();
    const first = await all(user.id);
    await startup.onApplicationBootstrap();

    const byId = new Map(first.map((c) => [c.id, c]));
    const parentOf = (id: string) => byId.get(byId.get(id)!.parentId!)?.name;
    expect(byId.get(auto)).toMatchObject({
      name: "Insurance",
      defaultKey: "automobile.sub.insurance",
    });
    expect(parentOf(auto)).toBe("Automobile");
    expect(parentOf(health)).toBe("Healthcare");
    expect(byId.get(health)).toMatchObject({
      name: "Insurance",
      defaultKey: "healthcare.sub.insurance",
    });
    expect(first.filter((c) => c.name === "Health")).toHaveLength(0);
    expect(await all(user.id)).toHaveLength(first.length);
  });

  it("keeps both when an unmarked renamed parent already holds the place", async () => {
    const user = await createTestUserDirect(dataSource);
    const make = (name: string, parentId?: string) =>
      createTestCategory(dataSource, user.id, { name, parentId });
    const insurance = await make("Insurance");
    const old = await make("Automobile", insurance.id);
    const car = await make("Car costs");
    for (const n of ["Accessories", "Car Payment", "Charging", "Cleaning"]) {
      await make(n, car.id);
    }
    for (const n of ["Fines", "Fuel", "Maintenance", "Parking"]) {
      await make(n, car.id);
    }
    const mine = await make("Insurance", car.id);

    await startup.onApplicationBootstrap();

    const byId = new Map((await all(user.id)).map((c) => [c.id, c]));
    expect(byId.get(car.id)?.defaultKey).toBe("automobile");
    expect(byId.get(mine.id)?.defaultKey).toBe("automobile.sub.insurance");
    expect(byId.get(old.id)).toMatchObject({
      parentId: insurance.id,
      defaultKey: null,
    });
  });

  it("hides, restores by undo, and unhides a default", async () => {
    const user = await createTestUserDirect(dataSource);
    await createTestCategory(dataSource, user.id, { name: "Mine" });
    await startup.onApplicationBootstrap();
    const target = (await all(user.id)).find(
      (c) => c.name === "Interest Expense",
    )!;
    const as = <T>(fn: () => Promise<T>) => withUserContext(user.id, fn);
    const listed = async () =>
      (await as(() => service.findAll(user.id))).some(
        (c) => c.id === target.id,
      );

    await as(() => service.remove(user.id, target.id));
    expect(await listed()).toBe(false);
    expect(
      (
        await as(() => service.findAll(user.id, false, { includeHidden: true }))
      ).find((c) => c.id === target.id)?.isHidden,
    ).toBe(true);

    // The history entry is written after the delete returns.
    await new Promise((resolve) => setTimeout(resolve, 500));
    await as(() => history.undo(user.id));
    expect(await listed()).toBe(true);
    await as(() => history.redo(user.id));
    expect(await listed()).toBe(false);

    await as(() => service.unhide(user.id, target.id));
    expect(await listed()).toBe(true);
  });

  it("undoes an older delete onto the default that has since taken its place", async () => {
    const user = await createTestUserDirect(dataSource);
    const as = <T>(fn: () => Promise<T>) => withUserContext(user.id, fn);
    const old = await createTestCategory(dataSource, user.id, {
      name: "Interest Expense",
    });
    await as(() => service.remove(user.id, old.id));
    await createTestCategory(dataSource, user.id, { name: "Mine" });
    await startup.onApplicationBootstrap();

    await new Promise((resolve) => setTimeout(resolve, 500));
    await as(() => history.undo(user.id));

    expect(
      (await all(user.id)).filter((c) => c.name === "Interest Expense"),
    ).toHaveLength(1);
  });
});
