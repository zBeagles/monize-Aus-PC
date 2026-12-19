import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource } from "typeorm";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import {
  Account,
  AccountSubType,
  AccountType,
} from "../accounts/entities/account.entity";
import { Security } from "../securities/entities/security.entity";
import { InvestmentTaxStatement } from "./entities/investment-tax-statement.entity";
import { InvestmentTaxStatementsService } from "./investment-tax-statements.service";
import { zeroStatementAmounts } from "./statement-fields";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);

/**
 * `InvestmentTaxStatementsService` (docs/specs/investment-tax-statements.md):
 * one statement per security per investment account per year, on the
 * owner's own account and security, every refusal before the write.
 */
describe("InvestmentTaxStatementsService", () => {
  const userId = "user-1";
  let statements: Record<string, jest.Mock>;
  let accounts: Record<string, jest.Mock>;
  let securities: Record<string, jest.Mock>;
  let scoped: ReturnType<typeof createScopedDbMocks>;
  let service: InvestmentTaxStatementsService;

  const brokerage = {
    id: "acc-1",
    userId,
    name: "CommSec HIN 1",
    accountType: AccountType.INVESTMENT,
    accountSubType: AccountSubType.INVESTMENT_BROKERAGE,
  };

  const viewRow = {
    id: "s-1",
    account_id: "acc-1",
    account_name: "CommSec HIN 1",
    currency_code: "AUD",
    security_id: "sec-1",
    security_symbol: "VAS",
    security_name: "Vanguard Australian Shares",
    financial_year: 2026,
    non_primary_production_income: "40.00000000",
    franked_distributions: "150.00000000",
    franking_credits: "51.43000000",
    tfn_amounts_withheld: "0.00000000",
    net_capital_gain: "20.00000000",
    total_capital_gains: "40.00000000",
    assessable_foreign_income: "5.00000000",
    other_net_foreign_income: "5.00000000",
    foreign_income_tax_offset: "0.75000000",
    amit_cost_base_increase: "0.00000000",
    amit_cost_base_decrease: "12.50000000",
  };

  beforeEach(() => {
    statements = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => ({ ...v, id: "s-1" })),
      findOne: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      count: jest.fn().mockResolvedValue(0),
    };
    accounts = { findOne: jest.fn().mockResolvedValue(brokerage) };
    securities = { count: jest.fn().mockResolvedValue(1) };
    scoped = createScopedDbMocks([
      [InvestmentTaxStatement, statements],
      [Account, accounts],
      [Security, securities],
    ]);
    scoped.manager.query.mockResolvedValue([viewRow]);
    service = new InvestmentTaxStatementsService(
      scoped.dataSource as unknown as DataSource,
    );
  });

  it("lists a year's statements with their holding named", async () => {
    const result = await service.list(userId, 2026);
    expect(result).toEqual([
      {
        id: "s-1",
        accountId: "acc-1",
        accountName: "CommSec HIN 1",
        currencyCode: "AUD",
        securityId: "sec-1",
        securitySymbol: "VAS",
        securityName: "Vanguard Australian Shares",
        financialYear: 2026,
        nonPrimaryProductionIncome: 40,
        frankedDistributions: 150,
        frankingCredits: 51.43,
        tfnAmountsWithheld: 0,
        netCapitalGain: 20,
        totalCapitalGains: 40,
        assessableForeignIncome: 5,
        otherNetForeignIncome: 5,
        foreignIncomeTaxOffset: 0.75,
        amitCostBaseIncrease: 0,
        amitCostBaseDecrease: 12.5,
      },
    ]);
    const [sql, params] = scoped.manager.query.mock.calls[0];
    expect(sql).toContain("s.user_id = $1 AND s.financial_year = $2");
    expect(params).toEqual([userId, 2026]);
  });

  it("lists every year when none is given", async () => {
    await service.list(userId);
    const [sql, params] = scoped.manager.query.mock.calls[0];
    expect(sql).not.toContain("financial_year = $");
    expect(params).toEqual([userId]);
  });

  it("creates a statement, an omitted figure zero and the rest rounded", async () => {
    await service.create(userId, {
      accountId: "acc-1",
      securityId: "sec-1",
      financialYear: 2026,
      frankingCredits: 51.428571,
    });
    expect(statements.save).toHaveBeenCalledWith({
      userId,
      accountId: "acc-1",
      securityId: "sec-1",
      financialYear: 2026,
      ...zeroStatementAmounts(),
      frankingCredits: 51.4286,
    });
  });

  it("refuses a second statement for the same holding and year", async () => {
    statements.count.mockResolvedValue(1);
    await expect(
      service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-1",
        financialYear: 2026,
      }),
    ).rejects.toThrow(ConflictException);
    expect(statements.save).not.toHaveBeenCalled();
  });

  it("refuses an account that is not the owner's", async () => {
    accounts.findOne.mockResolvedValue(null);
    await expect(
      service.create(userId, {
        accountId: "acc-x",
        securityId: "sec-1",
        financialYear: 2026,
      }),
    ).rejects.toThrow(NotFoundException);
    expect(accounts.findOne).toHaveBeenCalledWith({
      where: { id: "acc-x", userId },
    });
    expect(statements.save).not.toHaveBeenCalled();
  });

  it.each([
    ["a bank account", { accountType: AccountType.CHEQUING }],
    [
      "the cash half of an investment pair",
      { accountSubType: AccountSubType.INVESTMENT_CASH },
    ],
  ])("refuses %s", async (_label, change) => {
    accounts.findOne.mockResolvedValue({ ...brokerage, ...change });
    await expect(
      service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-1",
        financialYear: 2026,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(statements.save).not.toHaveBeenCalled();
  });

  it("refuses a security that is not the owner's", async () => {
    securities.count.mockResolvedValue(0);
    await expect(
      service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-x",
        financialYear: 2026,
      }),
    ).rejects.toThrow(NotFoundException);
    expect(securities.count).toHaveBeenCalledWith({
      where: { id: "sec-x", userId },
    });
    expect(statements.save).not.toHaveBeenCalled();
  });

  it("writes only the figures that changed", async () => {
    statements.findOne.mockResolvedValue({
      id: "s-1",
      userId,
      ...zeroStatementAmounts(),
      frankingCredits: 51.43,
      frankedDistributions: 120,
    });
    await service.update(userId, "s-1", {
      frankingCredits: 51.43,
      frankedDistributions: 150,
    });
    expect(statements.update).toHaveBeenCalledWith(
      { id: "s-1", userId },
      { frankedDistributions: 150 },
    );
  });

  it("writes nothing when nothing changed", async () => {
    statements.findOne.mockResolvedValue({
      id: "s-1",
      userId,
      ...zeroStatementAmounts(),
    });
    await service.update(userId, "s-1", { frankingCredits: 0 });
    expect(statements.update).not.toHaveBeenCalled();
  });

  it("refuses to change or delete another owner's statement", async () => {
    statements.findOne.mockResolvedValue(null);
    await expect(
      service.update(userId, "s-x", { frankingCredits: 1 }),
    ).rejects.toThrow(NotFoundException);
    statements.delete.mockResolvedValue({ affected: 0 });
    await expect(service.remove(userId, "s-x")).rejects.toThrow(
      NotFoundException,
    );
    expect(statements.delete).toHaveBeenCalledWith({ id: "s-x", userId });
  });

  it("deletes the owner's statement", async () => {
    await service.remove(userId, "s-1");
    expect(statements.delete).toHaveBeenCalledWith({ id: "s-1", userId });
  });

  it("answers not found when a written statement cannot be read back", async () => {
    scoped.manager.query.mockResolvedValue([]);
    statements.findOne.mockResolvedValue({
      id: "s-1",
      userId,
      ...zeroStatementAmounts(),
    });
    await expect(service.update(userId, "s-1", {})).rejects.toThrow(
      NotFoundException,
    );
  });
});
