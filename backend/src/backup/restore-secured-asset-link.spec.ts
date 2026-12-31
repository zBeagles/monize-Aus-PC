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

  it("leaves a newer file's unlinked loan unlinked, and a line of credit alone", () => {
    const rows = [
      house,
      { id: "loan", account_type: "LOAN", secured_asset_account_id: null },
      { id: "loc", account_type: "LINE_OF_CREDIT" },
      { ...house, id: "shed", linked_loan_account_id: "loc" },
    ];
    expect(withSecuredAssetFromLegacyLink(rows)).toEqual(rows);
  });
});
