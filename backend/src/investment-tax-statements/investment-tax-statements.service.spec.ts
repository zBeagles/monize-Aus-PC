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
import {
  InvestmentAction,
  InvestmentTransaction,
} from "../securities/entities/investment-transaction.entity";
import { HoldingsService } from "../securities/holdings.service";
import { ReportCurrencyService } from "../built-in-reports/report-currency.service";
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
  let investmentTxs: Record<string, jest.Mock>;
  let holdings: {
    rebuildScopesFromTransactions: jest.Mock;
    costBaseAdjustmentEffects: jest.Mock;
  };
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
    adjustment_transaction_id: null,
    return_of_capital_in_year: false,
    company_dividend: false,
  };
  const vasAud = { id: "sec-1", userId, symbol: "VAS", currencyCode: "AUD" };

  const stored = {
    id: "s-1",
    userId,
    accountId: "acc-1",
    securityId: "sec-1",
    financialYear: 2026,
    adjustmentTransactionId: null as string | null,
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
    accounts = {
      findOne: jest
        .fn()
        .mockResolvedValue({ ...brokerage, currencyCode: "AUD" }),
    };
    securities = { findOne: jest.fn().mockResolvedValue(vasAud) };
    investmentTxs = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => ({ ...v, id: "it-1" })),
      findOne: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      delete: jest.fn(),
    };
    holdings = {
      rebuildScopesFromTransactions: jest.fn(),
      costBaseAdjustmentEffects: jest.fn(),
    };
    scoped = createScopedDbMocks([
      [InvestmentTaxStatement, statements],
      [Account, accounts],
      [Security, securities],
      [InvestmentTransaction, investmentTxs],
    ]);
    scoped.manager.query.mockResolvedValue([viewRow]);
    service = new InvestmentTaxStatementsService(
      scoped.dataSource as unknown as DataSource,
      holdings as unknown as HoldingsService,
      {
        getFinancialYearStartMonth: jest.fn().mockResolvedValue(7),
      } as unknown as ReportCurrencyService,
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
        adjustmentTransactionId: null,
        returnOfCapitalInYear: false,
        companyDividend: false,
      },
    ]);
    const [sql, params] = scoped.manager.query.mock.calls[0];
    expect(sql).toContain("s.user_id = $1 AND s.financial_year = $3");
    expect(params).toEqual([userId, 7, 2026]);
  });

  it("returns a security's statements with the AMIT effect per account", async () => {
    holdings.costBaseAdjustmentEffects.mockResolvedValue(
      new Map([["acc-1", -12.5]]),
    );
    const result = await service.securityCostBase(userId, "sec-1");
    expect(result.accounts).toEqual([
      { accountId: "acc-1", amitEffect: -12.5 },
    ]);
    expect(result.statements).toHaveLength(1);
    const [sql, params] = scoped.manager.query.mock.calls[0];
    expect(sql).toContain("s.user_id = $1 AND s.security_id = $3");
    expect(params).toEqual([userId, 7, "sec-1"]);
    expect(holdings.costBaseAdjustmentEffects).toHaveBeenCalledWith(
      userId,
      "sec-1",
      scoped.manager,
    );
  });

  it("lists every year when none is given", async () => {
    await service.list(userId);
    const [sql, params] = scoped.manager.query.mock.calls[0];
    expect(sql).not.toContain("financial_year = $");
    expect(params).toEqual([userId, 7]);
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
      companyDividend: false,
    });
  });

  it.each([
    ["STOCK", undefined, true],
    ["ETF", undefined, false],
    ["STOCK", false, false],
  ])(
    "saves a %s statement (chosen %s) with company dividend %s",
    async (securityType, companyDividend, expected) => {
      securities.findOne.mockResolvedValue({ ...vasAud, securityType });
      await service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-1",
        financialYear: 2026,
        companyDividend,
      });
      expect(statements.save).toHaveBeenCalledWith(
        expect.objectContaining({ companyDividend: expected }),
      );
    },
  );

  it("writes a changed statement type", async () => {
    statements.findOne.mockResolvedValue({
      ...stored,
      ...zeroStatementAmounts(),
      companyDividend: false,
    });
    await service.update(userId, "s-1", { companyDividend: true });
    expect(statements.update).toHaveBeenCalledWith(
      { id: "s-1", userId },
      { companyDividend: true },
    );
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
    securities.findOne.mockResolvedValue(null);
    await expect(
      service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-x",
        financialYear: 2026,
      }),
    ).rejects.toThrow(NotFoundException);
    expect(securities.findOne).toHaveBeenCalledWith({
      where: { id: "sec-x", userId },
    });
    expect(statements.save).not.toHaveBeenCalled();
  });

  it("writes only the figures that changed", async () => {
    statements.findOne.mockResolvedValue({
      ...stored,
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
      ...stored,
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
    await expect(service.remove(userId, "s-x")).rejects.toThrow(
      NotFoundException,
    );
    expect(statements.findOne).toHaveBeenCalledWith({
      where: { id: "s-x", userId },
      lock: { mode: "pessimistic_write" },
    });
    expect(statements.delete).not.toHaveBeenCalled();
  });

  it("deletes the owner's statement", async () => {
    statements.findOne.mockResolvedValue({ ...stored });
    await service.remove(userId, "s-1");
    expect(statements.delete).toHaveBeenCalledWith({ id: "s-1", userId });
    expect(investmentTxs.delete).not.toHaveBeenCalled();
    expect(holdings.rebuildScopesFromTransactions).not.toHaveBeenCalled();
  });

  describe("AMIT cost base adjustment (docs/specs/amit-cost-base-adjustment.md)", () => {
    it("creates a signed COST_BASE_ADJUSTMENT row on the last day of the year and links it", async () => {
      await service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-1",
        financialYear: 2026,
        amitCostBaseIncrease: 12,
        amitCostBaseDecrease: 37.5,
      });
      expect(investmentTxs.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          accountId: "acc-1",
          securityId: "sec-1",
          action: InvestmentAction.COST_BASE_ADJUSTMENT,
          transactionDate: "2026-06-30",
          quantity: null,
          price: null,
          totalAmount: -25.5,
          exchangeRate: 1,
        }),
      );
      expect(statements.update).toHaveBeenCalledWith(
        { id: "s-1", userId },
        { adjustmentTransactionId: "it-1" },
      );
      expect(holdings.rebuildScopesFromTransactions).toHaveBeenCalledWith(
        userId,
        [{ accountId: "acc-1", securityId: "sec-1" }],
        scoped.manager,
      );
    });

    it("writes no row when the AMIT figures net to zero", async () => {
      await service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-1",
        financialYear: 2026,
        amitCostBaseIncrease: 10,
        amitCostBaseDecrease: 10,
      });
      expect(investmentTxs.save).not.toHaveBeenCalled();
      expect(holdings.rebuildScopesFromTransactions).not.toHaveBeenCalled();
    });

    it("updates the linked row when the net changes", async () => {
      statements.findOne.mockResolvedValue({
        ...stored,
        ...zeroStatementAmounts(),
        amitCostBaseDecrease: 12.5,
        adjustmentTransactionId: "it-1",
      });
      investmentTxs.findOne.mockResolvedValue({
        id: "it-1",
        totalAmount: -12.5,
        transactionDate: "2026-06-30",
      });
      await service.update(userId, "s-1", { amitCostBaseDecrease: 20 });
      expect(investmentTxs.update).toHaveBeenCalledWith(
        { id: "it-1", userId },
        {
          totalAmount: -20,
          transactionDate: "2026-06-30",
          description: "AMIT cost base adjustment FY2026",
        },
      );
      expect(holdings.rebuildScopesFromTransactions).toHaveBeenCalled();
    });

    it("leaves the row alone when the net is unchanged", async () => {
      statements.findOne.mockResolvedValue({
        ...stored,
        ...zeroStatementAmounts(),
        amitCostBaseDecrease: 12.5,
        adjustmentTransactionId: "it-1",
      });
      investmentTxs.findOne.mockResolvedValue({
        id: "it-1",
        totalAmount: -12.5,
        transactionDate: "2026-06-30",
      });
      await service.update(userId, "s-1", { frankingCredits: 5 });
      expect(investmentTxs.update).not.toHaveBeenCalled();
      expect(holdings.rebuildScopesFromTransactions).not.toHaveBeenCalled();
    });

    it("deletes the row and unlinks it when the net becomes zero", async () => {
      statements.findOne.mockResolvedValue({
        ...stored,
        ...zeroStatementAmounts(),
        amitCostBaseDecrease: 12.5,
        adjustmentTransactionId: "it-1",
      });
      investmentTxs.findOne.mockResolvedValue({
        id: "it-1",
        totalAmount: -12.5,
        transactionDate: "2026-06-30",
      });
      await service.update(userId, "s-1", { amitCostBaseDecrease: 0 });
      expect(statements.update).toHaveBeenCalledWith(
        { id: "s-1", userId },
        { adjustmentTransactionId: null },
      );
      expect(investmentTxs.delete).toHaveBeenCalledWith({
        id: "it-1",
        userId,
      });
      expect(holdings.rebuildScopesFromTransactions).toHaveBeenCalled();
    });

    it("deletes the row with its statement", async () => {
      statements.findOne.mockResolvedValue({
        ...stored,
        adjustmentTransactionId: "it-1",
      });
      await service.remove(userId, "s-1");
      expect(investmentTxs.delete).toHaveBeenCalledWith({
        id: "it-1",
        userId,
      });
      expect(holdings.rebuildScopesFromTransactions).toHaveBeenCalled();
    });

    it("refuses AMIT figures across two currencies before writing", async () => {
      securities.findOne.mockResolvedValue({ ...vasAud, currencyCode: "USD" });
      await expect(
        service.create(userId, {
          accountId: "acc-1",
          securityId: "sec-1",
          financialYear: 2026,
          amitCostBaseDecrease: 5,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(statements.save).not.toHaveBeenCalled();
      expect(investmentTxs.save).not.toHaveBeenCalled();
    });

    it("accepts a statement across two currencies with no AMIT figures", async () => {
      securities.findOne.mockResolvedValue({ ...vasAud, currencyCode: "USD" });
      await service.create(userId, {
        accountId: "acc-1",
        securityId: "sec-1",
        financialYear: 2026,
        frankingCredits: 3,
      });
      expect(statements.save).toHaveBeenCalled();
    });
  });

  it("answers not found when a written statement cannot be read back", async () => {
    scoped.manager.query.mockResolvedValue([]);
    statements.findOne.mockResolvedValue({
      ...stored,
      ...zeroStatementAmounts(),
    });
    await expect(service.update(userId, "s-1", {})).rejects.toThrow(
      NotFoundException,
    );
  });
});
