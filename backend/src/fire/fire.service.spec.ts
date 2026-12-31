import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { FireService, assertCoherent } from "./fire.service";
import { FireScenario } from "./entities/fire-scenario.entity";
import { UserPreference } from "../users/entities/user-preference.entity";
import { defaultAgePension, defaultFireInputs } from "./fire-defaults";
import { FireInputs } from "./fire-types";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);

describe("FireService", () => {
  let service: FireService;
  let repo: Record<string, jest.Mock>;
  let queryBuilder: Record<string, jest.Mock>;
  let getLlmAccounts: jest.Mock;
  const userId = "user-1";
  const inputs = defaultFireInputs();
  const scenario = {
    id: "scenario-1",
    userId,
    name: "Plan A",
    inputs,
  } as FireScenario;

  beforeEach(() => {
    queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    repo = {
      find: jest.fn().mockResolvedValue([scenario]),
      findOne: jest.fn().mockResolvedValue(scenario),
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => ({ id: "new", ...v })),
      update: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };
    const prefs = {
      findOne: jest.fn().mockResolvedValue({ defaultCurrency: "AUD" }),
    };
    const { dataSource } = createScopedDbMocks([
      [FireScenario, repo],
      [UserPreference, prefs],
    ]);
    getLlmAccounts = jest.fn().mockResolvedValue({
      accounts: [],
      defaultCurrency: "AUD",
    });
    service = new FireService(
      dataSource as never,
      {
        getLlmAccounts,
      } as never,
    );
  });

  it("returns the defaults", () => {
    expect(service.defaults()).toEqual(defaultFireInputs());
  });

  it("starts a new person with a preservation age of 60", () => {
    expect(defaultFireInputs().people[0].preservationAgeOverride).toBe(60);
  });

  it("analyses the FIRE year, or the year asked for within the projection", async () => {
    const options = { crashFall: 0.3, shareOfShares: 0.7, volatility: 0 };
    const now = new Date(2031, 5, 1);
    const analyse = (given: FireInputs, year: number | null) =>
      service.analyse(userId, given, year, options, now);
    // No savings and no spending: retired from the first year.
    expect((await analyse(inputs, null)).analysis?.retireYear).toBe(2031);
    expect((await analyse(inputs, 2040)).analysis?.retireYear).toBe(2040);
    expect(await analyse({ ...inputs, annualExpenses: 1e6 }, null)).toEqual({
      analysis: null,
      currency: "AUD",
    });
    await expect(analyse(inputs, 2030)).rejects.toThrow(BadRequestException);
    await expect(analyse(inputs, 2199)).rejects.toThrow(BadRequestException);
  });

  it("projects from the current calendar year", async () => {
    const result = await service.project(userId, inputs, new Date(2031, 5, 1));
    expect(result.summary.startYear).toBe(2031);
    expect(result.years[0].year).toBe(2031);
    expect(result.linkedBalances).toEqual([{ nonSuper: 0, super: 0 }]);
    expect(result.currency).toBe("AUD");
    // Nothing picked: no account is read at all.
    expect(getLlmAccounts).not.toHaveBeenCalled();
  });

  it("starts each balance from the picked accounts plus the amount typed", async () => {
    getLlmAccounts.mockResolvedValue({
      defaultCurrency: "AUD",
      accounts: [
        { id: "a-1", name: "Shares", balanceInDefaultCurrency: 50000.5 },
        { id: "a-2", name: "Cash", balanceInDefaultCurrency: 10000 },
        { id: "a-3", name: "Super", balanceInDefaultCurrency: 200000 },
      ],
    });
    const picked: FireInputs = {
      ...inputs,
      people: [
        {
          ...inputs.people[0],
          nonSuperBalance: 1000,
          superBalance: 0,
          nonSuperAccountIds: ["a-1", "a-2"],
          superAccountIds: ["a-3"],
        },
      ],
    };
    const result = await service.project(userId, picked, new Date(2031, 5, 1));
    expect(getLlmAccounts).toHaveBeenCalledWith(userId, {
      accountIds: ["a-1", "a-2", "a-3"],
      status: "all",
    });
    expect(result.linkedBalances).toEqual([
      { nonSuper: 60000.5, super: 200000 },
    ]);
    expect(result.years[0].nonSuperStart).toBe(61000.5);
    expect(result.years[0].superStart).toBe(200000);
  });

  describe("accounts picked for the Age Pension", () => {
    const now = new Date(2026, 5, 1);
    const retiree = (
      pension: Partial<ReturnType<typeof defaultAgePension>>,
    ): FireInputs => ({
      ...inputs,
      people: [
        {
          ...inputs.people[0],
          birthDate: "1956-01-01",
          superBalance: 300000,
        },
      ],
      agePension: { ...defaultAgePension(), ...pension },
    });
    beforeEach(() => {
      getLlmAccounts.mockResolvedValue({
        defaultCurrency: "AUD",
        accounts: [
          { id: "car", name: "Car", balanceInDefaultCurrency: 20000 },
          { id: "unit", name: "Unit", balanceInDefaultCurrency: 500000 },
          { id: "loan", name: "Loan", balanceInDefaultCurrency: -450000 },
        ],
      });
    });

    it("counts the assets picked, less the loan on them, and not the home", async () => {
      const result = await service.project(
        userId,
        retiree({
          homeowner: false,
          otherAssets: 13000,
          homeAccountId: "home",
          exemptAccountIds: ["funeral"],
          otherAssetAccountIds: ["car", "unit", "loan"],
        }),
        now,
      );
      expect(getLlmAccounts).toHaveBeenCalledWith(userId, {
        accountIds: ["car", "unit", "loan"],
        status: "all",
      });
      expect(result.linkedOtherAssets).toBe(70000);
      // 300,000 of super, 70,000 linked and 13,000 typed. That is 50,000 over
      // a homeowner's 333,000, so 3,900 comes off the full 32,180.20.
      expect(result.years[0].agePensionAssets).toBe(383000);
      expect(result.years[0].agePension).toBeCloseTo(28280.2, 2);
    });

    it("counts and deems picked money, netting no loan or overdraft against it", async () => {
      getLlmAccounts.mockResolvedValue({
        defaultCurrency: "AUD",
        accounts: [
          { id: "cash", type: "SAVINGS", balanceInDefaultCurrency: 200000 },
          { id: "over", type: "CHEQUING", balanceInDefaultCurrency: -5000 },
          { id: "car", type: "ASSET", balanceInDefaultCurrency: 20000 },
          { id: "loan", type: "LOAN", balanceInDefaultCurrency: -450000 },
        ],
      });
      const result = await service.project(
        userId,
        retiree({ otherAssetAccountIds: ["cash", "over", "car", "loan"] }),
        now,
      );
      // 300,000 of super and 200,000 in the bank; the loan takes the car only.
      expect(result.linkedOtherAssets).toBe(200000);
      expect(result.years[0].agePensionAssets).toBe(500000);
      // Income test: deemed on 500,000 of money, 1.75% to 66,800 and 3.75%
      // above, is 17,414, so half of 11,538 over 5,876 comes off 32,180.20.
      // The assets test takes 13,026, so it is the lower.
      expect(result.years[0].agePension).toBeCloseTo(19154.2, 1);
    });

    it("treats a household that picked its home as homeowners without reading it", async () => {
      const [picked, renting] = await Promise.all(
        [{ homeAccountId: "home" }, {}].map((home) =>
          service.project(
            userId,
            retiree({ homeowner: false, otherAssets: 100000, ...home }),
            now,
          ),
        ),
      );
      expect(getLlmAccounts).not.toHaveBeenCalled();
      expect(picked.years[0].agePension).toBeLessThan(
        renting.years[0].agePension,
      );
    });

    it("takes a linked loan off a typed asset, but never off super", async () => {
      const assetsWith = async (otherAssets: number) =>
        (
          await service.project(
            userId,
            retiree({ otherAssets, otherAssetAccountIds: ["loan"] }),
            now,
          )
        ).years[0].agePensionAssets;
      expect(await assetsWith(500000)).toBe(350000);
      expect(await assetsWith(13000)).toBe(300000);
    });

    it("refuses an account both exempt and counted, unless the pension is off", async () => {
      const twice = { homeAccountId: "car", otherAssetAccountIds: ["car"] };
      await expect(
        service.project(userId, retiree(twice), now),
      ).rejects.toThrow(/count only once/);
      const off = await service.project(
        userId,
        retiree({ ...twice, applies: false }),
        now,
      );
      expect(off.years[0].agePensionAssets).toBe(0);
    });
  });

  it("refuses a home loan that is also counted elsewhere", async () => {
    await expect(
      service.project(userId, {
        ...inputs,
        homeLoanAccountIds: ["loan"],
        agePension: {
          ...defaultAgePension(),
          otherAssetAccountIds: ["loan"],
        },
      }),
    ).rejects.toThrow(/count only once/);
  });

  it("refuses an account it cannot value, naming it, rather than counting zero", async () => {
    getLlmAccounts.mockResolvedValue({
      defaultCurrency: "AUD",
      accounts: [
        {
          id: "a-1",
          name: "US shares",
          currency: "USD",
          valuationComplete: true,
          balanceInDefaultCurrency: null,
        },
        {
          id: "a-2",
          name: "Unpriced",
          currency: "AUD",
          valuationComplete: false,
          balanceInDefaultCurrency: null,
        },
      ],
    });
    const withAccount = (id: string): FireInputs => ({
      ...inputs,
      people: [{ ...inputs.people[0], nonSuperAccountIds: [id] }],
    });
    await expect(service.project(userId, withAccount("a-1"))).rejects.toThrow(
      /US shares is in USD and there is no exchange rate to AUD/,
    );
    await expect(service.project(userId, withAccount("a-2"))).rejects.toThrow(
      /Unpriced holds a security with no current price/,
    );
  });

  it("refuses an account that is gone or picked twice", async () => {
    await expect(
      service.project(userId, {
        ...inputs,
        people: [{ ...inputs.people[0], superAccountIds: ["gone"] }],
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.project(userId, {
        ...inputs,
        people: [
          {
            ...inputs.people[0],
            nonSuperAccountIds: ["a-1"],
            superAccountIds: ["a-1"],
          },
        ],
      }),
    ).rejects.toThrow(/count only once/);
  });

  it("lists the owner's scenarios by name", async () => {
    await expect(service.findAll(userId)).resolves.toEqual([scenario]);
    expect(repo.find).toHaveBeenCalledWith({
      where: { userId },
      order: { name: "ASC" },
    });
  });

  it("refuses a scenario the owner does not have", async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne(userId, "missing")).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { id: "missing", userId },
    });
  });

  it("creates a scenario owned by the caller", async () => {
    const created = await service.create(userId, { name: "Plan B", inputs });
    expect(created).toEqual({ id: "new", userId, name: "Plan B", inputs });
  });

  it("refuses a duplicate name before writing", async () => {
    queryBuilder.getOne.mockResolvedValue(scenario);
    await expect(
      service.create(userId, { name: "plan a", inputs }),
    ).rejects.toThrow(ConflictException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("refuses incoherent inputs before writing", async () => {
    const bad = {
      ...inputs,
      returnMix: { ...inputs.returnMix, unrealisedGains: 0.9 },
    };
    await expect(
      service.create(userId, { name: "Bad", inputs: bad }),
    ).rejects.toThrow(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it("updates only the fields sent, ignoring its own name", async () => {
    const result = await service.update(userId, "scenario-1", {
      name: "Plan A2",
    });
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      "scenario.id <> :exceptId",
      { exceptId: "scenario-1" },
    );
    expect(repo.update).toHaveBeenCalledWith(
      { id: "scenario-1", userId },
      { name: "Plan A2" },
    );
    expect(result.name).toBe("Plan A2");
  });

  it("does not write an update that changes nothing", async () => {
    await service.update(userId, "scenario-1", {});
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("refuses to update another owner's scenario before writing", async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.update(userId, "other", { inputs })).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.update).not.toHaveBeenCalled();
  });

  it("deletes an owned scenario and refuses a missing one", async () => {
    await service.remove(userId, "scenario-1");
    expect(repo.delete).toHaveBeenCalledWith({ id: "scenario-1", userId });
    repo.findOne.mockResolvedValue(null);
    repo.delete.mockClear();
    await expect(service.remove(userId, "x")).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.delete).not.toHaveBeenCalled();
  });
});

describe("assertCoherent", () => {
  const base = defaultFireInputs();
  const withAdjustment = (
    adjustment: Partial<FireInputs["adjustments"][number]>,
  ): FireInputs => ({
    ...base,
    adjustments: [
      {
        label: "x",
        kind: "SALARY",
        person: 0,
        fromYear: 2030,
        toYear: null,
        amount: 1,
        ...adjustment,
      },
    ],
  });

  it("accepts the defaults", () => {
    expect(() => assertCoherent(base)).not.toThrow();
  });

  it("refuses an income change for a person not in the scenario", () => {
    expect(() => assertCoherent(withAdjustment({ person: 1 }))).toThrow(
      BadRequestException,
    );
    // An expense belongs to the household, whatever person it names.
    expect(() =>
      assertCoherent(withAdjustment({ person: 1, kind: "EXPENSE" })),
    ).not.toThrow();
  });

  it("refuses a change that ends before it starts", () => {
    expect(() => assertCoherent(withAdjustment({ toYear: 2029 }))).toThrow(
      BadRequestException,
    );
    expect(() =>
      assertCoherent(withAdjustment({ toYear: 2030 })),
    ).not.toThrow();
  });
});
