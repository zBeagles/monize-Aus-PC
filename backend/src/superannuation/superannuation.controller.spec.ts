import { SuperannuationController } from "./superannuation.controller";
import { SuperannuationService } from "./superannuation.service";
import { SuperStatementService } from "./super-statement.service";
import { SuperTransactionService } from "./super-transaction.service";
import { SuperCarryForwardService } from "./super-carry-forward.service";
import { SuperOptionService } from "./super-option.service";

describe("SuperannuationController", () => {
  const service = {
    getSettings: jest.fn().mockResolvedValue({}),
    updateSettings: jest.fn().mockResolvedValue({}),
    listFunds: jest.fn().mockResolvedValue([]),
    upsertFund: jest.fn().mockResolvedValue({}),
    removeFund: jest.fn().mockResolvedValue(undefined),
    summary: jest.fn().mockResolvedValue({}),
  };
  const statements = { recordBalance: jest.fn().mockResolvedValue({}) };
  const transactions = {
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
  };
  const carry = {
    getYear: jest.fn().mockResolvedValue({}),
    setInput: jest.fn().mockResolvedValue(undefined),
  };
  const options = {
    list: jest.fn().mockResolvedValue({}),
    addOption: jest.fn().mockResolvedValue({}),
    removeOption: jest.fn().mockResolvedValue({}),
    setSplit: jest.fn().mockResolvedValue({}),
    createSwitch: jest.fn().mockResolvedValue({}),
    deleteSwitch: jest.fn().mockResolvedValue({}),
    deleteSplit: jest.fn().mockResolvedValue({}),
    recordBalance: jest.fn().mockResolvedValue({}),
  };
  const controller = new SuperannuationController(
    service as unknown as SuperannuationService,
    options as unknown as SuperOptionService,
    statements as unknown as SuperStatementService,
    transactions as unknown as SuperTransactionService,
    carry as unknown as SuperCarryForwardService,
  );
  const req = { user: { id: "user-1" } };

  it("passes the JWT's user to every option route", async () => {
    const dto = {} as never;
    await controller.listOptions(req, "acc-1");
    await controller.addOption(req, "acc-1", dto);
    await controller.removeOption(req, "acc-1", "opt-1");
    await controller.recordOptionBalance(req, "acc-1", "opt-1", dto);
    await controller.setSplit(req, "acc-1", dto);
    await controller.createSwitch(req, "acc-1", dto);
    await controller.deleteSwitch(req, "acc-1", "sw-1");
    await controller.deleteSplit(req, "acc-1", "2025-10-01");
    expect(options.deleteSplit).toHaveBeenCalledWith(
      "user-1",
      "acc-1",
      "2025-10-01",
    );
    expect(options.list).toHaveBeenCalledWith("user-1", "acc-1");
    expect(options.addOption).toHaveBeenCalledWith("user-1", "acc-1", dto);
    expect(options.removeOption).toHaveBeenCalledWith(
      "user-1",
      "acc-1",
      "opt-1",
    );
    expect(options.recordBalance).toHaveBeenCalledWith(
      "user-1",
      "acc-1",
      "opt-1",
      dto,
    );
    expect(options.setSplit).toHaveBeenCalledWith("user-1", "acc-1", dto);
    expect(options.createSwitch).toHaveBeenCalledWith("user-1", "acc-1", dto);
    expect(options.deleteSwitch).toHaveBeenCalledWith(
      "user-1",
      "acc-1",
      "sw-1",
    );
  });

  it("passes the JWT's user to every route", async () => {
    const dto = {
      concessionalCap: 32500,
      nonConcessionalCap: 130000,
      currencyCode: "AUD",
    } as never;
    await controller.getSettings(req);
    await controller.updateSettings(req, dto);
    await controller.listFunds(req);
    await controller.upsertFund(req, "acc-1", { preservationDate: null });
    await controller.removeFund(req, "acc-1");
    await controller.summary(req, { financialYear: 2027 });
    await controller.carryForward(req, { financialYear: 2027 });
    await controller.setCarryForward(req, {
      kind: "balance",
      financialYear: 2027,
      amount: 1,
    });
    expect(carry.getYear).toHaveBeenCalledWith("user-1", 2027);
    expect(carry.setInput).toHaveBeenCalledWith(
      "user-1",
      "balance",
      2027,
      1,
      null,
    );
    expect(service.getSettings).toHaveBeenCalledWith("user-1");
    expect(service.updateSettings).toHaveBeenCalledWith("user-1", dto);
    expect(service.listFunds).toHaveBeenCalledWith("user-1");
    expect(service.upsertFund).toHaveBeenCalledWith("user-1", "acc-1", {
      preservationDate: null,
    });
    expect(service.removeFund).toHaveBeenCalledWith("user-1", "acc-1");
    expect(service.summary).toHaveBeenCalledWith("user-1", 2027);
    const row = { type: "fees", date: "2026-06-30", amount: 5 } as const;
    await controller.createTransaction(req, "acc-1", row);
    await controller.updateTransaction(req, "acc-1", "tx-1", row);
    expect(transactions.create).toHaveBeenCalledWith("user-1", "acc-1", row);
    expect(transactions.update).toHaveBeenCalledWith(
      "user-1",
      "acc-1",
      "tx-1",
      row,
    );
    const statement = { date: "2026-06-30", balance: 1 };
    await controller.recordBalance(req, "acc-1", statement);
    expect(statements.recordBalance).toHaveBeenCalledWith(
      "user-1",
      "acc-1",
      statement,
    );
  });
});
