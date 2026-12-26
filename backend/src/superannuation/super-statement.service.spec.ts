import { BadRequestException, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Account } from "../accounts/entities/account.entity";
import { CategoriesService } from "../categories/categories.service";
import { Category } from "../categories/entities/category.entity";
import { Currency } from "../currencies/entities/currency.entity";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import { TransactionsService } from "../transactions/transactions.service";
import { SuperStatementService } from "./super-statement.service";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);
jest.mock("../common/db/locks", () => ({
  lockAccountsForBalanceWrite: jest.fn(),
  lockCategoryOwnerShared: jest.fn(),
}));
jest.mock("../common/date-utils", () => ({
  ...jest.requireActual("../common/date-utils"),
  todayYMD: () => "2026-12-22",
}));

/** Statement balances (docs/specs/superannuation.md section 5c). */
describe("SuperStatementService", () => {
  const userId = "user-1";
  const dto = { date: "2026-06-30", balance: 1100 };
  let db: {
    fund: { account_id: string; tracking_method: string }[];
    units: unknown[];
    later: unknown[];
    options: unknown[];
    used: { id: string }[];
    balance: string;
  };
  let accounts: Record<string, jest.Mock>;
  let categories: Record<string, jest.Mock>;
  let account: { id: string; currencyCode: string; assetCategoryId: unknown };
  const transactions = { create: jest.fn(), recordCreatedHistory: jest.fn() };
  const categoriesService = { create: jest.fn() };
  let service: SuperStatementService;

  beforeEach(() => {
    jest.clearAllMocks();
    db = {
      fund: [{ account_id: "acc-cash", tracking_method: "balance" }],
      units: [],
      later: [],
      options: [],
      used: [],
      balance: "1000.00000000",
    };
    account = { id: "acc-cash", currencyCode: "AUD", assetCategoryId: "cat-e" };
    accounts = {
      findOne: jest.fn().mockImplementation(async () => account),
      update: jest.fn(),
    };
    categories = { findOne: jest.fn().mockResolvedValue(null) };
    const scoped = createScopedDbMocks([
      [Account, accounts],
      [Category, categories],
      [
        Currency,
        { findOne: jest.fn().mockResolvedValue({ decimalPlaces: 2 }) },
      ],
    ]);
    scoped.manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes("super_fund_options")) return db.options;
      if (sql.includes("f.tracking_method")) return db.fund;
      if (sql.includes("investment_transactions")) return db.units;
      if (sql.includes("t.category_id = $3")) return db.later;
      if (sql.includes("asset_category_id AS id")) return db.used;
      return [{ balance: db.balance }];
    });
    transactions.create.mockResolvedValue({ id: "tx-1" });
    categoriesService.create.mockResolvedValue({ id: "cat-new" });
    service = new SuperStatementService(
      scoped.dataSource as unknown as DataSource,
      transactions as unknown as TransactionsService,
      categoriesService as unknown as CategoriesService,
    );
  });

  it("writes the difference from the ledger as one earnings row", async () => {
    await expect(service.recordBalance(userId, "acc-1", dto)).resolves.toEqual({
      earnings: 100,
      transactionId: "tx-1",
    });
    expect(transactions.create).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        accountId: "acc-cash",
        amount: 100,
        categoryId: "cat-e",
        transactionDate: "2026-06-30",
      }),
      { skipRules: true, recordHistory: false },
    );
    expect(transactions.recordCreatedHistory).toHaveBeenCalledWith(userId, {
      id: "tx-1",
    });
  });

  it("refuses a fund-level amount once the fund has options", async () => {
    db.options = [{}];
    await expect(service.recordBalance(userId, "acc-1", dto)).rejects.toThrow(
      BadRequestException,
    );
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it("hands the fund form its earnings category, adopting a new one", async () => {
    await expect(service.adoptEarnings(userId, "acc-1")).resolves.toBe("cat-e");
    expect(accounts.update).not.toHaveBeenCalled();
    account.assetCategoryId = null;
    await expect(service.adoptEarnings(userId, "acc-1")).resolves.toBe(
      "cat-new",
    );
    expect(accounts.update).toHaveBeenCalledWith(
      { id: "acc-cash", userId },
      { assetCategoryId: "cat-new" },
    );
  });

  it("writes a loss as a negative row", async () => {
    db.balance = "1200";
    await service.recordBalance(userId, "acc-1", dto);
    expect(transactions.create.mock.calls[0][1].amount).toBe(-100);
  });

  it("writes nothing when the balance already matches", async () => {
    db.balance = "1100";
    await expect(service.recordBalance(userId, "acc-1", dto)).resolves.toEqual({
      earnings: 0,
      transactionId: null,
    });
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it.each([
    ["a future date", { date: "2027-01-01" }, () => {}],
    ["a later statement", {}, () => (db.later = [1])],
    ["holdings", {}, () => (db.units = [1])],
    [
      "a unit-tracked investment",
      {},
      () => (db.fund[0].tracking_method = "units"),
    ],
  ])("refuses %s before writing", async (_name, change, arrange) => {
    arrange();
    await expect(
      service.recordBalance(userId, "acc-1", { ...dto, ...change }),
    ).rejects.toThrow(BadRequestException);
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it("refuses an account that is not a fund", async () => {
    db.fund = [];
    await expect(service.recordBalance(userId, "acc-1", dto)).rejects.toThrow(
      NotFoundException,
    );
  });

  it("refuses to book a whole balance as earnings on an empty account", async () => {
    db.balance = "0";
    await expect(service.recordBalance(userId, "acc-1", dto)).rejects.toThrow(
      BadRequestException,
    );
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it("creates the earnings category on the first statement", async () => {
    account.assetCategoryId = null;
    await service.recordBalance(userId, "acc-1", dto);
    expect(categoriesService.create).toHaveBeenCalledWith(userId, {
      name: "Superannuation (income)",
      type: "income",
      taxExcluded: false,
      taxDeductible: false,
    });
    expect(categoriesService.create).toHaveBeenCalledWith(userId, {
      name: "Super Investment Returns",
      type: "income",
      parentId: "cat-new",
      taxExcluded: true,
      taxDeductible: false,
    });
    expect(accounts.update).toHaveBeenCalledWith(
      { id: "acc-cash", userId },
      { assetCategoryId: "cat-new" },
    );
  });

  it("reuses the category another fund already uses", async () => {
    account.assetCategoryId = null;
    db.used = [{ id: "cat-used" }];
    await service.recordBalance(userId, "acc-1", dto);
    expect(categoriesService.create).not.toHaveBeenCalled();
    expect(transactions.create.mock.calls[0][1].categoryId).toBe("cat-used");
  });
});
