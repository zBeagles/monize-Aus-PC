import { BadRequestException, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { TargetAllocationService } from "./target-allocation.service";
import { Account } from "../accounts/entities/account.entity";
import { AssetAllocationTarget } from "./entities/asset-allocation-target.entity";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);
jest.mock("../common/default-currency.util", () => ({
  resolveUserDefaultCurrency: jest.fn(async () => "AUD"),
}));

describe("TargetAllocationService", () => {
  const userId = "user-1";
  let targetsRepo: { findOne: jest.Mock; upsert: jest.Mock };
  let accountsRepo: { find: jest.Mock; update: jest.Mock };
  let lookThrough: Record<string, unknown>;
  let valuation: Record<string, unknown>;
  let service: TargetAllocationService;

  beforeEach(() => {
    targetsRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
    };
    accountsRepo = {
      find: jest.fn().mockResolvedValue([
        {
          id: "super",
          assetWeightings: [{ name: "equity", weight: 0.5 }],
        },
      ]),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    lookThrough = {
      items: [
        {
          assetClass: "Equities",
          assetClassKey: "equity",
          totalValue: 3000,
        },
      ],
      unclassifiedValue: 0,
      unclassifiedSymbols: [],
      valuationComplete: true,
      unpricedSymbols: [],
      missingRatePairs: [],
    };
    valuation = {
      knownCashValueSubtotal: 1000,
      totalCashValue: 1000,
      cashMissingRatePairs: [],
      holdingsByAccount: [
        {
          accountId: "super",
          accountName: "Super",
          currencyCode: "AUD",
          cashBalance: 1000,
        },
      ],
    };
    const { dataSource } = createScopedDbMocks([
      [AssetAllocationTarget, targetsRepo],
      [Account, accountsRepo],
    ]);
    service = new TargetAllocationService(
      dataSource as unknown as DataSource,
      {
        getPortfolioValuation: jest.fn(async () => valuation),
      } as never,
      {
        getAssetClassWeightings: jest.fn(async () => lookThrough),
      } as never,
      {
        primeLiveRates: jest.fn(),
        convertToDefault: jest.fn(async (v: number) => v),
      } as never,
    );
  });

  it("counts a balance by the classes it is invested in", async () => {
    targetsRepo.findOne.mockResolvedValue({
      targets: [{ assetClass: "equity", targetPercent: 100 }],
    });
    const result = await service.getTargetAllocation(userId);
    expect(result.totalValue).toBe(4000);
    expect(result.rows.map((r) => [r.assetClass, r.currentValue])).toEqual([
      ["equity", 3500],
      ["cash", 500],
    ]);
    expect(result.rows[0].tradeValue).toBe(500);
    expect(result.balances[0].slices).toEqual([
      { assetClass: "equity", targetPercent: 50 },
    ]);
  });

  it("withholds the total while a cash balance is unconverted", async () => {
    valuation.totalCashValue = null;
    valuation.cashMissingRatePairs = ["USD->AUD"];
    const result = await service.getTargetAllocation(userId);
    expect(result.totalValue).toBeNull();
    expect(result.valuationComplete).toBe(false);
    expect(result.missingRatePairs).toEqual(["USD->AUD"]);
  });

  it("saves a mix under canonical names", async () => {
    await service.setTargets(userId, [
      { assetClass: "Stocks", targetPercent: 100 },
    ]);
    expect(targetsRepo.upsert).toHaveBeenCalledWith(
      { userId, targets: [{ assetClass: "equity", targetPercent: 100 }] },
      ["userId"],
    );
  });

  it("refuses a bad mix without writing", async () => {
    await expect(
      service.setTargets(userId, [{ assetClass: "equity", targetPercent: 90 }]),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.setBalanceMix(userId, "super", [
        { assetClass: "equity", targetPercent: 90 },
        { assetClass: "cash", targetPercent: 20 },
      ]),
    ).rejects.toThrow(BadRequestException);
    expect(targetsRepo.upsert).not.toHaveBeenCalled();
    expect(accountsRepo.update).not.toHaveBeenCalled();
  });

  it("saves a balance mix on the owner's investment account only", async () => {
    await service.setBalanceMix(userId, "super", [
      { assetClass: "equity", targetPercent: 70 },
    ]);
    expect(accountsRepo.update).toHaveBeenCalledWith(
      { id: "super", userId, accountType: "INVESTMENT" },
      { assetWeightings: [{ name: "equity", weight: 0.7 }] },
    );
    accountsRepo.update.mockResolvedValue({ affected: 0 });
    await expect(service.setBalanceMix(userId, "x", [])).rejects.toThrow(
      NotFoundException,
    );
  });
});
