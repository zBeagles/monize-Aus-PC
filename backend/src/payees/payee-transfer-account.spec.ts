import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { assertPayeeTransferAccount } from "./payee-transfer-account";

describe("assertPayeeTransferAccount", () => {
  const manager = (account: unknown) => {
    const findOne = jest.fn().mockResolvedValue(account);
    return {
      findOne,
      m: { getRepository: () => ({ findOne }) } as unknown as EntityManager,
    };
  };

  it("accepts one of the person's own accounts", async () => {
    const { m, findOne } = manager({ id: "a1", accountSubType: null });
    await expect(
      assertPayeeTransferAccount(m, "u1", "a1"),
    ).resolves.toBeUndefined();
    expect(findOne).toHaveBeenCalledWith({
      where: { id: "a1", userId: "u1" },
    });
  });

  it.each([
    ["an account the person does not own", null],
    ["a brokerage", { id: "a1", accountSubType: "INVESTMENT_BROKERAGE" }],
  ])("refuses %s", async (_case, account) => {
    const { m } = manager(account);
    await expect(assertPayeeTransferAccount(m, "u1", "a1")).rejects.toThrow(
      BadRequestException,
    );
  });

  it("asks nothing when none is named", async () => {
    const { m, findOne } = manager(null);
    await assertPayeeTransferAccount(m, "u1", null);
    expect(findOne).not.toHaveBeenCalled();
  });
});
