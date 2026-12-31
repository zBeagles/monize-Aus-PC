import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import {
  assertSecuredAssetAccount,
  SECURABLE_LOAN_TYPES,
} from "./secured-asset-account";
import { AccountType } from "./entities/account.entity";

describe("assertSecuredAssetAccount", () => {
  const manager = (row: unknown) =>
    ({
      findOne: jest.fn().mockResolvedValue(row),
    }) as unknown as EntityManager;

  it("accepts the caller's open asset account, looked up by owner", async () => {
    const m = manager({ accountType: AccountType.ASSET, isClosed: false });
    await expect(
      assertSecuredAssetAccount(m, "u1", "a1"),
    ).resolves.toBeUndefined();
    expect(m.findOne).toHaveBeenCalledWith(expect.anything(), {
      where: { id: "a1", userId: "u1" },
    });
  });

  it("accepts an other-type account, which has the equity panel too", async () => {
    const m = manager({ accountType: AccountType.OTHER, isClosed: false });
    await expect(
      assertSecuredAssetAccount(m, "u1", "a1"),
    ).resolves.toBeUndefined();
  });

  it.each([
    ["another user's or a missing account", null],
    ["a non-asset account", { accountType: AccountType.SAVINGS }],
    ["a closed asset", { accountType: AccountType.ASSET, isClosed: true }],
  ])("refuses %s", async (_name, row) => {
    await expect(
      assertSecuredAssetAccount(manager(row), "u1", "a1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("reads nothing when no asset is named", async () => {
    const m = manager(null);
    await assertSecuredAssetAccount(m, "u1", null);
    expect(m.findOne).not.toHaveBeenCalled();
  });
});

it("lets a loan, mortgage or line of credit be secured", () => {
  expect([...SECURABLE_LOAN_TYPES].sort()).toEqual([
    AccountType.LINE_OF_CREDIT,
    AccountType.LOAN,
    AccountType.MORTGAGE,
  ]);
});
