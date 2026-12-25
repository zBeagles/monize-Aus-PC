import { NotFoundException } from "@nestjs/common";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import {
  InvestmentAction,
  InvestmentTransaction,
} from "../securities/entities/investment-transaction.entity";
import {
  createScopedDbMocks,
  ManagerMock,
} from "../test-helpers/scoped-db-testing";
import { CapitalGainsService } from "./capital-gains.service";
import type { CapitalGainsSettings } from "./capital-gains.types";
import { todayYMD } from "../common/date-utils";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);
jest.mock("../common/date-utils", () => ({
  ...jest.requireActual("../common/date-utils"),
  todayYMD: jest.fn(),
}));

const ALEX = "11111111-1111-4111-8111-111111111111";

const summary = (year: number, part: Record<string, unknown> = {}) => ({
  financialYear: year,
  financialYearStartMonth: 7,
  startDate: `${year - 1}-07-01`,
  endDate: `${year}-06-30`,
  currency: "AUD",
  missingCurrencies: [],
  taxStatements: { complete: true, figures: {}, capitalGains: [] },
  ...part,
});

const tx = (
  id: string,
  action: InvestmentAction,
  transactionDate: string,
  quantity: number,
  part: Record<string, unknown> = {},
) => ({
  id,
  action,
  transactionDate,
  quantity,
  price: 10,
  accountId: "a1",
  securityId: "s1",
  account: { name: "Broker", householdMemberId: null },
  security: { symbol: "VAS", name: "Vanguard" },
  ...part,
});
const bought = (id: string, date: string, quantity: number, cost: number) => ({
  tx: tx(id, InvestmentAction.BUY, date, quantity),
  step: { quantity: 0, acquired: cost },
});
const sold = (
  id: string,
  date: string,
  quantity: number,
  proceeds: number | null,
) => ({
  tx: tx(id, InvestmentAction.SELL, date, quantity),
  step: { quantity: 0, disposal: { proceeds } },
});

describe("CapitalGainsService", () => {
  let manager: ManagerMock;
  let settings: Partial<CapitalGainsSettings>;
  let superAccounts: string[];
  let statementYears: number[];
  let rows: unknown[];
  let members: { count: jest.Mock };
  let sales: { findOne: jest.Mock };
  let taxReports: { getTaxSummary: jest.Mock };
  let service: CapitalGainsService;

  beforeEach(() => {
    settings = {};
    superAccounts = [];
    statementYears = [];
    rows = [
      bought("b1", "2024-01-10", 100, 1000),
      bought("b2", "2025-12-01", 100, 1500),
      sold("x1", "2026-02-01", 150, 3000),
    ];
    members = { count: jest.fn().mockResolvedValue(0) };
    sales = { findOne: jest.fn() };
    const mocks = createScopedDbMocks([
      [HouseholdMember, members],
      [InvestmentTransaction, sales],
    ]);
    manager = mocks.manager;
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT capital_gains_settings")) {
        return [{ capital_gains_settings: settings }];
      }
      if (sql.includes("superannuation_funds")) {
        return superAccounts.map((id) => ({ id }));
      }
      if (sql.includes("investment_tax_statements")) {
        return statementYears.map((y) => ({ financial_year: y }));
      }
      return [];
    });
    taxReports = {
      getTaxSummary: jest.fn(async (_user: string, year = 2026) =>
        summary(year),
      ),
    };
    service = new CapitalGainsService(
      mocks.dataSource as never,
      {
        replayInCurrency: jest.fn(async () => ({
          rows,
          missingPairs: () => ["USD->AUD"],
        })),
      } as never,
      taxReports as never,
      {
        resolveStoredRate: jest.fn(async () => ({ rate: 1 })),
      } as never,
    );
    (todayYMD as jest.Mock).mockReturnValue("2026-12-31");
  });

  it("works out the year's net gain and names the holding (spec example 1)", async () => {
    const result = await service.getYear("u1", 2026);
    expect(result.unavailable).toBeNull();
    expect(result.disposals).toHaveLength(1);
    expect(result.disposals[0]).toMatchObject({
      symbol: "VAS",
      accountName: "Broker",
      method: "fifo",
      proceeds: 3000,
      cost: 1750,
      gain: 1250,
    });
    expect(result.summary).toMatchObject({
      otherGains: 250,
      discountGains: 1000,
      netCapitalGain: 750,
      netGainBeyondStatements: 750,
    });
  });

  it("uses the choice stored for the sale", async () => {
    settings = { saleMethods: [{ transactionId: "x1", method: "lowestGain" }] };
    rows[2] = sold("x1", "2026-02-01", 150, 2400);
    const result = await service.getYear("u1", 2026);
    expect(result.disposals[0].method).toBe("lowestGain");
    expect(result.summary?.netCapitalGain).toBe(250);
  });

  it("carries an earlier year's loss into the year", async () => {
    rows.unshift(
      bought("b0", "2023-08-01", 10, 700),
      sold("x0", "2023-09-01", 10, 200),
    );
    const result = await service.getYear("u1", 2026);
    // 500 off: all 250 other, then 250 of the 1,000 discounted.
    expect(result.summary).toMatchObject({
      lossesBroughtForward: 500,
      netCapitalGain: 375,
    });
    expect(result.disposals.map((d) => d.transactionId)).toEqual(["x1"]);
  });

  it("starts from the losses the owner states", async () => {
    rows.unshift(sold("x0", "2023-09-01", 10, 200));
    const unknown = await service.getYear("u1", 2026);
    expect(unknown.unknownPriorYears).toEqual([2024]);
    expect(unknown.summary?.netCapitalGain).toBeNull();

    settings = {
      openingLosses: [{ memberId: null, financialYear: 2026, amount: 500 }],
    };
    const result = await service.getYear("u1", 2026);
    expect(result.openingLoss).toEqual({ financialYear: 2026, amount: 500 });
    expect(result.unknownPriorYears).toEqual([]);
    expect(result.summary).toMatchObject({
      lossesBroughtForward: 500,
    });
  });

  it("ignores a stated loss for a later year", async () => {
    settings = {
      openingLosses: [{ memberId: null, financialYear: 2027, amount: 500 }],
    };
    const result = await service.getYear("u1", 2026);
    expect(result.summary?.lossesBroughtForward).toBe(0);
  });

  it("withholds the net gain and names the pair when a rate is missing", async () => {
    rows[2] = sold("x1", "2026-02-01", 100, null);
    const result = await service.getYear("u1", 2026);
    expect(result.summary).toMatchObject({
      netCapitalGain: null,
      netGainBeyondStatements: null,
      knownNetCapitalGain: 0,
    });
    expect(result.gaps).toEqual([
      expect.objectContaining({
        symbol: "VAS",
        reason: "unknownRate",
        pairs: ["USD->AUD"],
      }),
    ]);
  });

  it("counts statement gains, with the person's losses off before the discount", async () => {
    statementYears = [2026];
    rows = [
      bought("b1", "2025-08-01", 10, 160),
      sold("x1", "2025-09-01", 10, 100),
    ];
    taxReports.getTaxSummary.mockImplementation(async () =>
      summary(2026, {
        taxStatements: {
          complete: true,
          figures: { totalCapitalGains: 300, netCapitalGain: 160 },
          capitalGains: [{ total: 300, net: 160 }],
        },
      }),
    );
    const result = await service.getYear("u1", 2026);
    expect(result.summary).toMatchObject({
      statementOtherGains: 20,
      statementDiscountGains: 280,
      netCapitalGain: 120,
      netGainBeyondStatements: -40,
    });
  });

  it("takes each statement apart on its own", async () => {
    statementYears = [2026];
    rows = [];
    settings = {
      openingLosses: [{ memberId: null, financialYear: 2026, amount: 300 }],
    };
    taxReports.getTaxSummary.mockImplementation(async () =>
      summary(2026, {
        taxStatements: {
          complete: true,
          figures: { totalCapitalGains: 1000, netCapitalGain: 700 },
          capitalGains: [
            { total: 1000, net: 500 },
            { total: 0, net: 200 },
          ],
        },
      }),
    );
    const result = await service.getYear("u1", 2026);
    expect(result.summary).toMatchObject({
      statementOtherGains: 200,
      statementDiscountGains: 1000,
      netCapitalGain: 450,
    });
  });

  it("asks for losses from before the first year covered", async () => {
    rows.unshift(
      bought("b0", "1998-08-01", 10, 700),
      sold("x0", "1999-09-01", 10, 200),
    );
    const result = await service.getYear("u1", 2026);
    expect(result.unknownPriorYears).toEqual([2000]);
    expect(result.summary?.netCapitalGain).toBeNull();
  });

  it("shows a person a loss entered before the household had people", async () => {
    settings = {
      openingLosses: [{ memberId: null, financialYear: 2026, amount: 500 }],
    };
    members.count.mockResolvedValue(1);
    const result = await service.getYear("u1", 2026, ALEX);
    expect(result.unassignedOpeningLoss).toEqual({
      financialYear: 2026,
      amount: 500,
    });
    expect(result.summary?.lossesBroughtForward).toBe(0);
  });

  it("gives no gain for units moved to another person", async () => {
    const inRow = tx("i1", InvestmentAction.TRANSFER_IN, "2026-03-01", 50, {
      accountId: "a2",
      linkedTransactionId: "o1",
      account: { name: "Sam's", householdMemberId: "sam" },
    });
    rows = [
      bought("b1", "2024-01-10", 50, 500),
      {
        tx: tx("o1", InvestmentAction.TRANSFER_OUT, "2026-03-01", 50),
        step: { quantity: 0 },
      },
      { tx: inRow, step: { quantity: 0 } },
    ];
    for (const { tx: r } of rows.slice(0, 2) as Array<{
      tx: Record<string, unknown>;
    }>) {
      r.account = { name: "Alex's", householdMemberId: ALEX };
    }
    members.count.mockResolvedValue(2);
    const result = await service.getYear("u1", 2026, ALEX);
    expect(result.gaps).toEqual([
      expect.objectContaining({
        reason: "changedOwner",
        accountName: "Alex's",
      }),
    ]);
    expect(result.summary?.netCapitalGain).toBeNull();
  });

  it("withholds the net gain when a statement has no rate", async () => {
    statementYears = [2026];
    taxReports.getTaxSummary.mockImplementation(async () =>
      summary(2026, {
        missingCurrencies: ["USD"],
        taxStatements: { complete: false, figures: {}, capitalGains: [] },
      }),
    );
    const result = await service.getYear("u1", 2026);
    expect(result.missingCurrencies).toEqual(["USD"]);
    expect(result.summary?.netCapitalGain).toBeNull();
  });

  it("leaves out super, and shares a joint holding", async () => {
    superAccounts = ["a1"];
    expect((await service.getYear("u1", 2026)).disposals).toEqual([]);
    superAccounts = [];
    members.count.mockResolvedValue(2);
    const result = await service.getYear("u1", 2026, ALEX);
    expect(result.disposals[0]).toMatchObject({ share: 0.5, proceeds: 1500 });
    expect(result.summary?.netCapitalGain).toBe(375);
  });

  it("leaves out another person's holding", async () => {
    members.count.mockResolvedValue(2);
    for (const entry of rows as Array<{ tx: Record<string, unknown> }>) {
      entry.tx.account = { name: "Sam's", householdMemberId: "sam" };
    }
    const result = await service.getYear("u1", 2026, ALEX);
    expect(result.disposals).toEqual([]);
    expect(result.summary?.netCapitalGain).toBe(0);
  });

  it.each([
    ["unsupportedYear", 2000, {}],
    ["financialYearNotJuly", 2026, { financialYearStartMonth: 1 }],
    ["currencyNotAud", 2026, { currency: "USD" }],
    ["notStarted", 2027, { startDate: "2027-01-01" }],
  ])("gives no figure: %s in %i", async (status, year, part) => {
    taxReports.getTaxSummary.mockResolvedValue(summary(year, part));
    const result = await service.getYear("u1", year);
    expect(result).toMatchObject({ unavailable: status, summary: null });
  });

  it("asks for a person in a household", async () => {
    members.count.mockResolvedValue(2);
    expect((await service.getYear("u1", 2026)).unavailable).toBe(
      "choosePerson",
    );
  });

  describe("settings", () => {
    const written = () => {
      const call = manager.query.mock.calls.find(([sql]: [string]) =>
        sql.startsWith("UPDATE user_preferences"),
      );
      return call ? JSON.parse(call[1][1]) : null;
    };

    it("replaces one person's stated loss and keeps the others", async () => {
      settings = {
        openingLosses: [
          { memberId: null, financialYear: 2024, amount: 1 },
          { memberId: "sam", financialYear: 2024, amount: 3 },
          { memberId: ALEX, financialYear: 2024, amount: 2 },
        ],
      };
      members.count.mockResolvedValue(1);
      await service.setOpeningLoss("u1", 2026, 50, ALEX);
      expect(written().openingLosses).toEqual([
        { memberId: "sam", financialYear: 2024, amount: 3 },
        { memberId: ALEX, financialYear: 2026, amount: 50 },
      ]);
    });

    it("clears a stated loss", async () => {
      settings = {
        openingLosses: [{ memberId: null, financialYear: 2024, amount: 1 }],
      };
      await service.setOpeningLoss("u1", 2026, null);
      expect(written().openingLosses).toEqual([]);
    });

    it("refuses another household's person before writing", async () => {
      await expect(
        service.setOpeningLoss("u1", 2026, 50, ALEX),
      ).rejects.toThrow(NotFoundException);
      expect(written()).toBeNull();
    });

    it("stores a sale's choice, and drops it for the default", async () => {
      sales.findOne.mockResolvedValue({ action: InvestmentAction.REDEEM });
      await service.setSaleMethod("u1", "x1", "lowestGain");
      expect(sales.findOne).toHaveBeenCalledWith({
        where: { id: "x1", userId: "u1" },
      });
      expect(written().saleMethods).toEqual([
        { transactionId: "x1", method: "lowestGain" },
      ]);
      manager.query.mock.calls.length = 0;
      settings = {
        saleMethods: [{ transactionId: "x1", method: "lowestGain" }],
      };
      await service.setSaleMethod("u1", "x1", "fifo");
      expect(written().saleMethods).toEqual([]);
    });

    it.each([null, { action: InvestmentAction.BUY }])(
      "refuses a row that is not the owner's sale before writing",
      async (found) => {
        sales.findOne.mockResolvedValue(found);
        await expect(
          service.setSaleMethod("u1", "x1", "lowestGain"),
        ).rejects.toThrow(NotFoundException);
        expect(written()).toBeNull();
      },
    );
  });
});
