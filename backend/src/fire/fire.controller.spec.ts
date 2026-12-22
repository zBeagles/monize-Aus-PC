import { Test, TestingModule } from "@nestjs/testing";
import { FireController } from "./fire.controller";
import { FireService } from "./fire.service";
import { FireTrackingService } from "./fire-tracking.service";
import { defaultFireInputs } from "./fire-defaults";

describe("FireController", () => {
  let controller: FireController;
  const tracking = { actualSpending: jest.fn(), recordProgress: jest.fn() };
  let mockService: Record<string, jest.Mock>;
  const req = { user: { id: "user-1" } };
  const inputs = defaultFireInputs();

  beforeEach(async () => {
    mockService = {
      defaults: jest.fn().mockReturnValue(inputs),
      project: jest.fn().mockResolvedValue({ summary: {}, years: [] }),
      analyse: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FireController],
      providers: [
        { provide: FireService, useValue: mockService },
        { provide: FireTrackingService, useValue: tracking },
      ],
    }).compile();
    controller = module.get(FireController);
  });

  it("delegates every route with the JWT user id", async () => {
    expect(controller.defaults()).toBe(inputs);
    await expect(controller.project(req, inputs as never)).resolves.toEqual({
      summary: {},
      years: [],
    });
    expect(mockService.project).toHaveBeenCalledWith("user-1", inputs);

    await controller.findAll(req);
    expect(mockService.findAll).toHaveBeenCalledWith("user-1");
    await controller.findOne(req, "s-1");
    expect(mockService.findOne).toHaveBeenCalledWith("user-1", "s-1");
    await controller.create(req, { name: "A", inputs: inputs as never });
    expect(mockService.create).toHaveBeenCalledWith("user-1", {
      name: "A",
      inputs,
    });
    await controller.update(req, "s-1", { name: "B" });
    expect(mockService.update).toHaveBeenCalledWith("user-1", "s-1", {
      name: "B",
    });
    await controller.remove(req, "s-1");
    expect(mockService.remove).toHaveBeenCalledWith("user-1", "s-1");
    const options = { crashFall: 0.3, shareOfShares: 0.7, volatility: 0.12 };
    await controller.analyse(req, {
      inputs,
      retireYear: 2040,
      ...options,
    } as never);
    expect(mockService.analyse).toHaveBeenCalledWith(
      "user-1",
      inputs,
      2040,
      options,
    );
    await controller.actualSpending(req);
    expect(tracking.actualSpending).toHaveBeenCalledWith("user-1");
    await controller.recordProgress(req);
    expect(tracking.recordProgress).toHaveBeenCalledWith("user-1");
  });
});
