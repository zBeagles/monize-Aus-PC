import { InvestmentTaxStatementsController } from "./investment-tax-statements.controller";
import { InvestmentTaxStatementsService } from "./investment-tax-statements.service";

describe("InvestmentTaxStatementsController", () => {
  const service = {
    list: jest.fn().mockResolvedValue([]),
    holdingPairs: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new InvestmentTaxStatementsController(
    service as unknown as InvestmentTaxStatementsService,
  );
  const req = { user: { id: "user-1" } };

  it("passes the JWT's user to every route", async () => {
    const dto = {
      accountId: "acc-1",
      securityId: "sec-1",
      financialYear: 2026,
      frankingCredits: 51.43,
    };
    await controller.list(req, 2026);
    await controller.holdingPairs(req, 2027);
    expect(service.holdingPairs).toHaveBeenCalledWith("user-1", 2027);
    await controller.create(req, dto);
    await controller.update(req, "s-1", { frankingCredits: 10 });
    await controller.remove(req, "s-1");
    expect(service.list).toHaveBeenCalledWith("user-1", 2026);
    expect(service.create).toHaveBeenCalledWith("user-1", dto);
    expect(service.update).toHaveBeenCalledWith("user-1", "s-1", {
      frankingCredits: 10,
    });
    expect(service.remove).toHaveBeenCalledWith("user-1", "s-1");
  });

  it("refuses a missing or unreadable PDF", async () => {
    await expect(controller.readPdf(undefined)).rejects.toThrow(/No text/);
    await expect(
      controller.readPdf({
        buffer: Buffer.from("nope"),
      } as Express.Multer.File),
    ).rejects.toThrow(/No text/);
  });
});
