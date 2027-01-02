import { EntityManager } from "typeorm";
import { BackupData } from "./backup-format";
import { BackupRestoreDatabaseService } from "./backup-restore-database.service";
import { withSecuredAssetFromLegacyLink } from "./restore-secured-asset-link";

describe("withSecuredAssetFromLegacyLink", () => {
  const house = {
    id: "house",
    account_type: "ASSET",
    linked_loan_account_id: "loan",
  };

  it("moves an old file's property link onto the loan", () => {
    const loan = { id: "loan", account_type: "MORTGAGE" };
    const out = withSecuredAssetFromLegacyLink([house, loan]);
    expect(out[1]).toEqual({ ...loan, secured_asset_account_id: "house" });
    expect(loan).not.toHaveProperty("secured_asset_account_id");
  });

  it("moves the link onto a line of credit too", () => {
    const loc = { id: "loan", account_type: "LINE_OF_CREDIT" };
    expect(withSecuredAssetFromLegacyLink([house, loc])[1]).toEqual({
      ...loc,
      secured_asset_account_id: "house",
    });
  });

  it("leaves a newer file's unlinked loan unlinked, and another account type alone", () => {
    const rows = [
      house,
      { id: "loan", account_type: "LOAN", secured_asset_account_id: null },
      { id: "loc", account_type: "CREDIT_CARD" },
      { ...house, id: "shed", linked_loan_account_id: "loc" },
    ];
    expect(withSecuredAssetFromLegacyLink(rows)).toEqual(rows);
  });
});

describe("restoring a file that predates secured_asset_account_id", () => {
  it("writes the loan's link in the deferred foreign key pass", async () => {
    const query = jest.fn().mockResolvedValue([]);
    await new BackupRestoreDatabaseService().restoreDeferredFkColumns(
      { query } as unknown as EntityManager,
      {
        accounts: [
          {
            id: "house",
            account_type: "ASSET",
            linked_loan_account_id: "loan",
          },
          { id: "loan", account_type: "MORTGAGE" },
        ],
      } as unknown as BackupData,
      "u1",
    );
    const call = query.mock.calls.find(([sql]) =>
      (sql as string).includes('SET "secured_asset_account_id"'),
    );
    expect(call?.[1]).toEqual([["house"], ["loan"], "u1"]);
  });
});
