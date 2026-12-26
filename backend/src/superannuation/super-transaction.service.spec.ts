import { BadRequestException, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { CategoriesService } from "../categories/categories.service";
import { Category } from "../categories/entities/category.entity";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import { Transaction } from "../transactions/entities/transaction.entity";
import { TransactionsService } from "../transactions/transactions.service";
import { SuperStatementService } from "./super-statement.service";
import { SuperTransactionService } from "./super-transaction.service";
import { SuperannuationService } from "./superannuation.service";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);

/** The fund form's rows (docs/specs/superannuation.md 5g). */
describe("SuperTransactionService", () => {
  const base = { date: "2026-06-30", amount: 100 };
  let funds: unknown[];
  let trades: unknown[];
  let options: { id: string }[];
  let row: Record<string, unknown> | null;
  let settings: Record<string, string | boolean | null>;
  const categories = { findOne: jest.fn() };
  const transactions = {
    create: jest.fn(),
    update: jest.fn(),
    recordCreatedHistory: jest.fn(),
  };
  const categoriesService = { create: jest.fn() };
  const superannuation = {
    listFunds: jest.fn(),
    getSettings: jest.fn(),
    adoptRoleCategory: jest.fn(),
  };
  const statements = { adoptEarnings: jest.fn() };
  let service: SuperTransactionService;

  beforeEach(() => {
    jest.clearAllMocks();
    funds = [
      { accountId: "acc-1", linkedAccountId: "acc-cash", currencyCode: "AUD" },
    ];
    trades = [];
    options = [];
    row = { id: "tx-1", isTransfer: false, isSplit: false };
    settings = {
      saved: true,
      employerCategoryId: "cat-sg",
      feesCategoryId: "cat-fee",
    };
    const scoped = createScopedDbMocks([
      [Category, categories],
      [Transaction, { findOne: jest.fn(async () => row) }],
    ]);
    scoped.manager.query.mockImplementation(async (sql: string) =>
      sql.includes("SELECT o.id FROM super_fund_options") ? options : trades,
    );
    superannuation.listFunds.mockImplementation(async () => funds);
    categories.findOne.mockResolvedValue(null);
    transactions.create.mockResolvedValue({ id: "tx-new" });
    categoriesService.create.mockResolvedValue({ id: "cat-new" });
    superannuation.getSettings.mockImplementation(async () => settings);
    statements.adoptEarnings.mockResolvedValue("cat-earn");
    service = new SuperTransactionService(
      scoped.dataSource as unknown as DataSource,
      transactions as unknown as TransactionsService,
      categoriesService as unknown as CategoriesService,
      superannuation as unknown as SuperannuationService,
      statements as unknown as SuperStatementService,
    );
  });

  it.each([
    [{ type: "employer" }, 100, "cat-sg"],
    [{ type: "fees" }, -100, "cat-fee"],
    // A refunded fee comes back in.
    [{ type: "fees", amount: -100 }, 100, "cat-fee"],
    [{ type: "earnings", amount: -100 }, -100, "cat-earn"],
    [{ type: "other", direction: "in", categoryId: "cat-x" }, 100, "cat-x"],
    [{ type: "other", direction: "out" }, -100, undefined],
  ])("writes %j as %d", async (dto, amount, categoryId) => {
    await expect(
      service.create("user-1", "acc-1", { ...base, ...dto } as never),
    ).resolves.toEqual({ transactionId: "tx-new" });
    const [userId, written, writeOptions] = transactions.create.mock.calls[0];
    expect(userId).toBe("user-1");
    expect(written).toMatchObject({
      accountId: "acc-cash",
      currencyCode: "AUD",
      transactionDate: "2026-06-30",
      amount,
    });
    expect(written.categoryId).toBe(categoryId);
    expect(writeOptions).toEqual({ skipRules: true, recordHistory: false });
  });

  it("files earnings under the chosen option, and refuses without one", async () => {
    options = [{ id: "opt-1" }];
    const earnings = { ...base, type: "earnings" } as never;
    await expect(service.create("user-1", "acc-1", earnings)).rejects.toThrow(
      BadRequestException,
    );
    expect(transactions.create).not.toHaveBeenCalled();
    await service.create("user-1", "acc-1", {
      ...base,
      type: "earnings",
      optionId: "opt-1",
    });
    expect(transactions.create).toHaveBeenCalledTimes(1);
  });

  it("creates and adopts a category for a role that has none", async () => {
    await service.create("user-1", "acc-1", { ...base, type: "tax" });
    expect(categoriesService.create).toHaveBeenCalledWith("user-1", {
      name: "Superannuation (expenses)",
      type: "expense",
      taxExcluded: false,
      taxDeductible: false,
    });
    expect(categoriesService.create).toHaveBeenCalledWith("user-1", {
      name: "Contribution Tax",
      type: "expense",
      parentId: "cat-new",
      taxExcluded: true,
      taxDeductible: false,
    });
    expect(superannuation.adoptRoleCategory).toHaveBeenCalledWith(
      "user-1",
      "tax",
      "cat-new",
    );
    expect(transactions.create.mock.calls[0][1]).toMatchObject({
      amount: -100,
      categoryId: "cat-new",
    });
  });

  it("files a member's own contribution as the default catalog does", async () => {
    await service.create("user-1", "acc-1", {
      ...base,
      type: "personalConcessional",
    });
    expect(categoriesService.create).toHaveBeenCalledWith("user-1", {
      name: "Super Contributions (Concessional)",
      type: "expense",
      parentId: "cat-new",
      taxExcluded: false,
      taxDeductible: true,
    });
    // Money into the fund all the same.
    expect(transactions.create.mock.calls[0][1].amount).toBe(100);
  });

  it("saves a role the settings only propose by name", async () => {
    await service.create("user-1", "acc-1", { ...base, type: "fees" });
    expect(superannuation.adoptRoleCategory).not.toHaveBeenCalled();
    settings = { ...settings, saved: false };
    await service.create("user-1", "acc-1", { ...base, type: "fees" });
    expect(superannuation.adoptRoleCategory).toHaveBeenCalledWith(
      "user-1",
      "fees",
      "cat-fee",
    );
    expect(categoriesService.create).not.toHaveBeenCalled();
  });

  it("reuses a category of that name", async () => {
    categories.findOne.mockResolvedValue({ id: "cat-old" });
    await service.create("user-1", "acc-1", { ...base, type: "insurance" });
    expect(categoriesService.create).not.toHaveBeenCalled();
    expect(transactions.create.mock.calls[0][1].categoryId).toBe("cat-old");
  });

  it("refuses an account that is not a fund before writing anything", async () => {
    funds = [];
    await expect(
      service.create("user-1", "acc-1", { ...base, type: "tax" }),
    ).rejects.toThrow(NotFoundException);
    expect(categoriesService.create).not.toHaveBeenCalled();
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it("updates a row, clearing what the form left empty", async () => {
    await service.update("user-1", "acc-1", "tx-1", {
      ...base,
      type: "other",
      direction: "in",
    });
    expect(transactions.update).toHaveBeenCalledWith(
      "user-1",
      "tx-1",
      {
        transactionDate: "2026-06-30",
        amount: 100,
        categoryId: null,
        description: null,
      },
      { alsoWrite: expect.any(Function) },
    );
  });

  it("refuses a row outside the fund, and one with a second side", async () => {
    const save = () =>
      service.update("user-1", "acc-1", "tx-1", { ...base, type: "fees" });
    row = null;
    await expect(save()).rejects.toThrow(NotFoundException);
    row = { isTransfer: true, isSplit: false };
    await expect(save()).rejects.toThrow(BadRequestException);
    row = { isTransfer: false, isSplit: true };
    await expect(save()).rejects.toThrow(BadRequestException);
    row = { isTransfer: false, isSplit: false };
    trades = [{}];
    await expect(save()).rejects.toThrow(BadRequestException);
    expect(transactions.update).not.toHaveBeenCalled();
  });
});
