import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { withUserContext } from "@/common/db/with-context";
import { withScopedDb } from "@/common/db/scoped-db";
import { switchOffInternetFeatures } from "@/external-lookups/reset-internet-toggles";
import {
  cleanTables,
  createIntegrationModule,
  createTestUserDirect,
} from "../helpers/integration-setup";

/**
 * A change of the master internet switch turns off this user's daily bank sync
 * and mailbox polling, and nobody else's.
 */
describe("switching off internet features (integration)", () => {
  jest.setTimeout(60000);

  let module: TestingModule;
  let dataSource: DataSource;

  beforeAll(async () => {
    module = await createIntegrationModule([]);
    dataSource = module.get(DataSource);
    await cleanTables(dataSource, ["users"]);
  });

  afterAll(async () => {
    await cleanTables(dataSource, ["users"]);
    await module.close();
  });

  async function userWithFeaturesOn(): Promise<string> {
    const { id } = await createTestUserDirect(dataSource);
    await dataSource.query(
      `INSERT INTO bank_sync_connections
         (user_id, institution_name, institution_country, status, auto_sync)
       VALUES ($1, 'Test Bank', 'AU', 'active', true)`,
      [id],
    );
    await dataSource.query(
      `INSERT INTO email_receipt_mailboxes
         (user_id, host, username, password_enc, enabled)
       VALUES ($1, 'imap.example.com', 'receipts', 'ciphertext', true)`,
      [id],
    );
    return id;
  }

  const flags = async (userId: string) => {
    const [row] = await dataSource.query(
      `SELECT
         (SELECT auto_sync FROM bank_sync_connections WHERE user_id = $1) AS sync,
         (SELECT enabled FROM email_receipt_mailboxes WHERE user_id = $1) AS poll`,
      [userId],
    );
    return row;
  };

  it("switches off one user's features and leaves another's on", async () => {
    const mine = await userWithFeaturesOn();
    const theirs = await userWithFeaturesOn();

    await withUserContext(mine, () =>
      withScopedDb(dataSource, (m) => switchOffInternetFeatures(m, mine)),
    );

    expect(await flags(mine)).toEqual({ sync: false, poll: false });
    expect(await flags(theirs)).toEqual({ sync: true, poll: true });
  });
});
