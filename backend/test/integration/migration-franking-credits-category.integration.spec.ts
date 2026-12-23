import { DataSource } from "typeorm";
import * as fs from "fs";
import * as path from "path";

import {
  INTEGRATION_TYPEORM_OPTIONS,
  cleanTables,
  createTestUserDirect,
} from "../helpers/integration-setup";
import { applyRlsPolicies } from "../helpers/rls-setup";

/**
 * The seeded "Franking Credits" category stops being Tax deductible and becomes
 * Tax excluded. Only the seeded state changes: a flag the user altered, a
 * subcategory, an income category and any other name stay as they are.
 *
 * A real database and the migration read from disk, since the assertion is
 * about what its SQL does to the rows.
 */
describe("migration 20261223081719_franking_credits_category_not_deductible.sql", () => {
  let dataSource: DataSource;
  let userId: string;

  const MIGRATION = path.join(
    __dirname,
    "../../../database/migrations",
    "20261223081719_franking_credits_category_not_deductible.sql",
  );

  const applyMigration = () =>
    dataSource.query(fs.readFileSync(MIGRATION, "utf8"));

  const insert = async (row: {
    name: string;
    deductible: boolean;
    excluded: boolean;
    type?: "income" | "expense";
    parentId?: string;
  }): Promise<string> => {
    const [{ id }] = (await dataSource.query(
      `INSERT INTO categories
         (user_id, parent_id, name, category_type, tax_deductible, tax_excluded)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        userId,
        row.parentId ?? null,
        row.name,
        row.type ?? "expense",
        row.deductible,
        row.excluded,
      ],
    )) as { id: string }[];
    return id;
  };

  const flagsOf = async (id: string) => {
    const [row] = (await dataSource.query(
      `SELECT tax_deductible, tax_excluded FROM categories WHERE id = $1`,
      [id],
    )) as { tax_deductible: boolean; tax_excluded: boolean }[];
    return [row.tax_deductible, row.tax_excluded];
  };

  beforeAll(async () => {
    dataSource = new DataSource(INTEGRATION_TYPEORM_OPTIONS as never);
    await dataSource.initialize();
    await applyRlsPolicies(dataSource);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
  });

  beforeEach(async () => {
    await cleanTables(dataSource, ["categories", "users"]);
    userId = (await createTestUserDirect(dataSource)).id;
  });

  it("changes only the seeded state, and a second run changes nothing", async () => {
    const seeded = await insert({
      name: "Franking Credits",
      deductible: true,
      excluded: false,
    });
    const untouched = await Promise.all([
      insert({ name: "franking credits", deductible: false, excluded: false }),
      insert({ name: "Franking Credits ", deductible: true, excluded: true }),
      insert({
        name: "Franking Credits",
        deductible: true,
        excluded: false,
        parentId: seeded,
      }),
      insert({
        name: "Franking Credits",
        deductible: true,
        excluded: false,
        type: "income",
      }),
      insert({
        name: "Charitable Donations",
        deductible: true,
        excluded: false,
      }),
    ]);
    const before = await Promise.all(untouched.map(flagsOf));

    await applyMigration();
    await applyMigration();

    expect(await flagsOf(seeded)).toEqual([false, true]);
    expect(await Promise.all(untouched.map(flagsOf))).toEqual(before);
  });
});
