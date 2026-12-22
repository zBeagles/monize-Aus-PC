import { BadRequestException } from "@nestjs/common";
import { TransferMatchService } from "./transfer-match.service";

jest.mock("../common/db/scoped-db", () => ({
  withScopedDb: (_ds: unknown, fn: (m: unknown) => unknown) => fn(mockManager),
}));
jest.mock("../common/db/locks", () => ({
  lockTransactionRows: jest.fn(),
}));
jest.mock("./reconciled-lock.util", () => ({
  assertReconciledRowsMutable: jest.fn(),
}));
jest.mock("../categories/category-fit", () => ({ fitCategory: jest.fn() }));

const locks = jest.requireMock("../common/db/locks");

const repo = { findOne: jest.fn(), update: jest.fn() };
const mockManager = {
  query: jest.fn(),
  find: jest.fn(),
  getRepository: () => repo,
};

const pair = (from: string, to: string) => ({
  from_id: from,
  from_account_id: "acc-1",
  from_account_name: "Everyday",
  from_date: "2026-12-01",
  from_amount: "-50.00000000",
  from_payee: null,
  to_id: to,
  to_account_id: "acc-2",
  to_account_name: "Savings",
  to_date: "2026-12-02",
  to_amount: "50.00000000",
  to_payee: null,
  currency_code: "AUD",
});

describe("TransferMatchService", () => {
  const transactions = {
    findOne: jest.fn(),
    snapshotTransaction: jest.fn(() => ({})),
  };
  const tags = { addTransactionTags: jest.fn() };
  const conversion = { recordConversion: jest.fn() };
  const netWorth = { triggerDebouncedRecalc: jest.fn() };
  const service = new TransferMatchService(
    {} as never,
    transactions as never,
    tags as never,
    conversion as never,
    netWorth as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    transactions.findOne.mockResolvedValue({
      id: "a",
      amount: -50,
      currencyCode: "AUD",
    });
    locks.lockTransactionRows.mockResolvedValue(
      new Map([
        ["a", {}],
        ["b", {}],
      ]),
    );
    repo.findOne.mockImplementation(({ where }) =>
      Promise.resolve({
        id: where.id,
        accountId: `acc-${where.id}`,
        categoryId: where.id === "b" ? "cat-b" : null,
      }),
    );
    mockManager.find.mockResolvedValue([{ tagId: "t1" }, { tagId: "t1" }]);
  });

  it("offers each row in one pair only, closest first", async () => {
    mockManager.query.mockResolvedValue([
      pair("a", "b"),
      pair("a", "c"),
      pair("d", "b"),
      pair("d", "c"),
    ]);

    const matches = await service.findMatches("u1");

    expect(matches.map((m) => [m.from.id, m.to.id])).toEqual([
      ["a", "b"],
      ["d", "c"],
    ]);
    expect(matches[0].from.amount).toBe(-50);
  });

  it("links both legs with one category and one tag set", async () => {
    mockManager.query.mockResolvedValue([{ id: "a" }]);

    await service.linkPair("u1", "a", "b");

    expect(repo.update).toHaveBeenCalledWith(
      { id: "a", userId: "u1" },
      {
        isTransfer: true,
        linkedTransactionId: "b",
        exchangeRate: 1,
        categoryId: "cat-b",
      },
    );
    expect(repo.update).toHaveBeenCalledWith(
      { id: "b", userId: "u1" },
      expect.objectContaining({ linkedTransactionId: "a" }),
    );
    expect(tags.addTransactionTags).toHaveBeenCalledWith(
      mockManager,
      "u1",
      ["a", "b"],
      ["t1"],
    );
    expect(netWorth.triggerDebouncedRecalc).toHaveBeenCalledTimes(2);
    expect(conversion.recordConversion).toHaveBeenCalled();
  });

  it("refuses a pair that no longer matches, writing nothing", async () => {
    mockManager.query.mockResolvedValue([]);

    await expect(service.linkPair("u1", "a", "b")).rejects.toThrow(
      BadRequestException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("refuses a row that is not the user's", async () => {
    locks.lockTransactionRows.mockResolvedValue(new Map([["a", {}]]));

    await expect(service.linkPair("u1", "a", "b")).rejects.toThrow(
      BadRequestException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });
});
