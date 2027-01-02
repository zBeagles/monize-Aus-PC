import { deleteUnusedPayees } from "./payee-unused.util";
import { countPayeeUsage } from "./payee-references";
import { Payee } from "./entities/payee.entity";

jest.mock("./payee-references", () => ({ countPayeeUsage: jest.fn() }));

describe("deleteUnusedPayees", () => {
  const rows = [{ id: "unused" }, { id: "used" }, { id: "aliased" }];
  const payees = {
    find: jest.fn().mockResolvedValue(rows),
    remove: jest.fn(async (list: { id?: string }[]) => {
      list.forEach((p) => delete p.id);
    }),
  };
  const aliases = {
    find: jest.fn().mockResolvedValue([{ payeeId: "aliased" }]),
  };
  const m = {
    getRepository: (entity: unknown) => (entity === Payee ? payees : aliases),
  } as never;

  it("deletes only a payee with no use and no alias, under a row lock", async () => {
    jest.mocked(countPayeeUsage).mockResolvedValue(new Map([["used", 1]]));

    const deleted = await deleteUnusedPayees(
      m,
      "u",
      rows.map((r) => r.id),
    );

    expect(deleted).toEqual([{ id: "unused" }]);
    expect(payees.remove).toHaveBeenCalledTimes(1);
    expect(payees.find).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: "pessimistic_write" } }),
    );
  });

  it("reads nothing for an empty list", async () => {
    payees.find.mockClear();
    expect(await deleteUnusedPayees(m, "u", [])).toEqual([]);
    expect(payees.find).not.toHaveBeenCalled();
  });
});
