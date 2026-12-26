import { readFileSync } from "fs";
import { join } from "path";
import { DataSource } from "typeorm";
import { TestingModule } from "@nestjs/testing";
import { Category } from "@/categories/entities/category.entity";
import { CategoriesModule } from "@/categories/categories.module";
import { Payee } from "@/payees/entities/payee.entity";
import {
  createIntegrationModule,
  cleanTables,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { createTestCategory } from "../helpers/test-factories";

describe("migration 20261226130000_remove_franking_credits_category.sql", () => {
  const sql = readFileSync(
    join(
      __dirname,
      "../../../database/migrations/20261226130000_remove_franking_credits_category.sql",
    ),
    "utf8",
  );
  let module: TestingModule;
  let dataSource: DataSource;

  beforeAll(async () => {
    module = await createIntegrationModule([CategoriesModule]);
    dataSource = module.get(DataSource);
  });
  afterAll(async () => {
    await module.close();
  });
  beforeEach(async () => {
    await cleanTables(dataSource, ["payees", "categories", "users"]);
  });

  it("deletes an unused one and releases a used one, twice over", async () => {
    const unused = await createTestUserDirect(dataSource);
    const used = await createTestUserDirect(dataSource, {
      email: "used@example.com",
    });
    const gone = await createTestCategory(dataSource, unused.id, {
      name: "Franking Credits",
    });
    const other = await createTestCategory(dataSource, unused.id, {
      name: "Groceries",
    });
    const kept = await createTestCategory(dataSource, used.id, {
      name: "Renamed",
    });
    await dataSource.manager.update(Category, kept.id, {
      defaultKey: "frankingCredits",
      isHidden: true,
    });
    await dataSource.manager.insert(Payee, {
      userId: used.id,
      name: "Fund",
      defaultCategoryId: kept.id,
    });

    await dataSource.query(sql);
    await dataSource.query(sql);

    const find = (id: string) =>
      dataSource.manager.findOne(Category, { where: { id } });
    expect(await find(gone.id)).toBeNull();
    expect(await find(other.id)).not.toBeNull();
    expect(await find(kept.id)).toMatchObject({
      defaultKey: null,
      isHidden: false,
    });
  });
});
