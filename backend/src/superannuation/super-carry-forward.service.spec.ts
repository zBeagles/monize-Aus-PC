import { NotFoundException } from "@nestjs/common";
import { todayYMD } from "../common/date-utils";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import { SuperCarryForwardService } from "./super-carry-forward.service";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);
jest.mock("../common/date-utils", () => ({
  ...jest.requireActual("../common/date-utils"),
  todayYMD: jest.fn(),
}));

const ALEX = "11111111-1111-4111-8111-111111111111";

describe("SuperCarryForwardService", () => {
  let stored: unknown;
  let firstDate: string;
  let byYear: Map<number, number | null>;
  let mocks: ReturnType<typeof createScopedDbMocks>;
  let service: SuperCarryForwardService;

  beforeEach(() => {
    stored = {};
    firstDate = "2021-07-01";
    byYear = new Map([
      [2022, 20_000],
      [2023, 27_500],
      [2024, 10_000],
      [2025, 30_000],
      [2026, 30_000],
      [2027, 5_000],
    ]);
    mocks = createScopedDbMocks([
      [
        HouseholdMember,
        { findOne: jest.fn(), count: jest.fn().mockResolvedValue(0) },
      ],
    ]);
    mocks.manager.query.mockImplementation(async (sql: string) =>
      sql.includes("SELECT super_carry_forward")
        ? [{ super_carry_forward: stored }]
        : [],
    );
    service = new SuperCarryForwardService(
      mocks.dataSource as never,
      {
        contributionHistory: jest.fn(async () => ({
          currencyCode: "AUD",
          settingsCap: 32_500,
          people: [{ householdMemberId: null, firstDate, byYear }],
        })),
      } as never,
    );
    (todayYMD as jest.Mock).mockReturnValue("2026-12-25");
  });

  it("adds the unused amounts of recorded years to this year's cap", async () => {
    stored = {
      balances: [{ memberId: null, financialYear: 2027, amount: 400_000 }],
    };
    const { people, applies } = await service.getYear("u1");
    expect(applies).toBe(true);
    expect(people[0]).toMatchObject({
      cap: 32_500,
      contributed: 5_000,
      balance: 400_000,
      eligible: true,
      // FY2022 is the first of the five years, fully covered by records.
      carried: 25_000,
      availableCap: 57_500,
    });
  });

  it("counts a year the records only begin part way through as unknown", async () => {
    firstDate = "2021-09-01";
    const { people } = await service.getYear("u1", 2027);
    expect(people[0].years[0]).toEqual({
      financialYear: 2022,
      unused: null,
      stated: null,
    });
    expect(people[0].carried).toBeNull();
  });

  const written = () => {
    const call = mocks.manager.query.mock.calls.find(([sql]: [string]) =>
      sql.startsWith("UPDATE user_preferences"),
    );
    return call ? JSON.parse(call[1][1]) : null;
  };

  it("replaces one typed figure and keeps the rest", async () => {
    stored = {
      balances: [{ memberId: null, financialYear: 2027, amount: 1 }],
      contributions: [{ memberId: null, financialYear: 2022, amount: 2 }],
    };
    await service.setInput("u1", "balance", 2027, 9, null);
    expect(written()).toEqual({
      balances: [{ memberId: null, financialYear: 2027, amount: 9 }],
      contributions: [{ memberId: null, financialYear: 2022, amount: 2 }],
    });
  });

  it("clears a figure", async () => {
    stored = {
      contributions: [{ memberId: null, financialYear: 2022, amount: 2 }],
    };
    await service.setInput("u1", "contributions", 2022, null, null);
    expect(written().contributions).toEqual([]);
  });

  it("refuses another household's person before writing", async () => {
    await expect(
      service.setInput("u1", "balance", 2027, 9, ALEX),
    ).rejects.toThrow(NotFoundException);
    expect(written()).toBeNull();
  });
});
