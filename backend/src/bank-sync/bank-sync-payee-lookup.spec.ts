import type { Payee } from "../payees/entities/payee.entity";
import {
  bankRowDescription,
  findExistingPayee,
  NO_PAYEE,
} from "./bank-sync-payee-lookup";

const payee = (over: Partial<Payee> = {}): Payee =>
  ({
    id: "payee-1",
    name: "Biedronka",
    defaultCategoryId: "cat-1",
    defaultCategory: { name: "Groceries" },
    ...over,
  }) as Payee;

describe("findExistingPayee", () => {
  const payees = {
    findByName: jest.fn(),
    findPayeeByAlias: jest.fn(),
  };
  beforeEach(() => {
    jest.resetAllMocks();
    payees.findByName.mockResolvedValue(null);
    payees.findPayeeByAlias.mockResolvedValue(null);
  });

  it("says `name` for an exact name, and does not ask the aliases", async () => {
    payees.findByName.mockResolvedValue(payee());
    await expect(findExistingPayee(payees, "u", "Biedronka")).resolves.toEqual({
      payeeId: "payee-1",
      payeeName: "Biedronka",
      defaultCategoryId: "cat-1",
      defaultCategoryName: "Groceries",
      via: "name",
    });
    expect(payees.findPayeeByAlias).not.toHaveBeenCalled();
  });

  it("skips a stored Transfer default: a synced row takes no Transfer category", async () => {
    payees.findByName.mockResolvedValue(
      payee({
        defaultCategory: { name: "Savings", categoryType: "transfer" } as never,
      }),
    );
    await expect(findExistingPayee(payees, "u", "Biedronka")).resolves.toEqual({
      payeeId: "payee-1",
      payeeName: "Biedronka",
      defaultCategoryId: null,
      defaultCategoryName: null,
      via: "name",
    });
  });

  it("says `alias` when only an alias matches", async () => {
    payees.findPayeeByAlias.mockResolvedValue(
      payee({ name: "Biedronka S.A.", defaultCategory: null as never }),
    );
    await expect(
      findExistingPayee(payees, "u", "BIEDRONKA 1"),
    ).resolves.toMatchObject({
      payeeName: "Biedronka S.A.",
      defaultCategoryName: null,
      via: "alias",
    });
  });

  it("is null when the user has no such payee", async () => {
    await expect(findExistingPayee(payees, "u", "Nobody")).resolves.toBeNull();
  });

  it("has no `via` for the no-payee marker", () => {
    expect(NO_PAYEE.via).toBeNull();
    expect(NO_PAYEE.payeeId).toBeNull();
  });
});

describe("findExistingPayee with ignored words", () => {
  it("tries the bank's text first, then the text without the words", async () => {
    const payees = {
      findByName: jest.fn(async (_u: string, text: string) =>
        text === "Aldi"
          ? ({ id: "p1", name: "Aldi", defaultCategoryId: null } as any)
          : null,
      ),
      findPayeeByAlias: jest.fn().mockResolvedValue(null),
    };
    await expect(
      findExistingPayee(payees, "u", "EFTPOS Aldi", ["eftpos"]),
    ).resolves.toMatchObject({
      payeeId: "p1",
      via: "name",
      strippedText: "Aldi",
    });
    expect(payees.findByName.mock.calls.map((c) => c[1])).toEqual([
      "EFTPOS Aldi",
      "Aldi",
    ]);
  });
});

describe("bankRowDescription", () => {
  it("keeps the bank's text when ignored words were removed", () => {
    expect(bankRowDescription(null, "EFTPOS Aldi", null, ["eftpos"])).toBe(
      "EFTPOS Aldi",
    );
  });

  it("leaves the description alone when the name did not change", () => {
    expect(bankRowDescription("memo", "Aldi", null, ["eftpos"])).toBe("memo");
  });
});
