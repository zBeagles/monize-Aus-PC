import { EntityManager } from "typeorm";
import { Account } from "./entities/account.entity";
import {
  mortgageScheduleEndDate,
  syncMortgageScheduleEnd,
} from "./mortgage-schedule-end.util";

describe("mortgageScheduleEndDate", () => {
  it("ends the day before the fixed period ends: 36 monthly payments", () => {
    expect(mortgageScheduleEndDate("2053-12-01", "2027-01-01")).toBe(
      "2026-12-31",
    );
  });

  it("takes the earlier of the loan term and the fixed period", () => {
    expect(mortgageScheduleEndDate("2025-12-01", "2027-01-01")).toBe(
      "2025-12-01",
    );
    expect(mortgageScheduleEndDate("2053-12-01", null)).toBe("2053-12-01");
    expect(mortgageScheduleEndDate(null, null)).toBeUndefined();
  });
});

describe("syncMortgageScheduleEnd", () => {
  const account = (termEndDate: string | null) =>
    ({
      userId: "u",
      scheduledTransactionId: "s",
      amortizationMonths: 360,
      paymentFrequency: "MONTHLY",
      paymentStartDate: "2024-01-01",
      termEndDate,
    }) as unknown as Account;

  const run = async (
    termEndDate: string | null,
    schedule: Record<string, unknown>,
  ) => {
    const repo = {
      findOne: jest.fn().mockResolvedValue(schedule),
      update: jest.fn(),
    };
    await syncMortgageScheduleEnd(
      { getRepository: () => repo } as unknown as EntityManager,
      account(termEndDate),
    );
    expect(repo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: "pessimistic_write" } }),
    );
    return repo.update.mock.calls[0]?.[1];
  };

  beforeEach(() =>
    jest.useFakeTimers({ now: new Date("2027-03-15T12:00:00Z") }),
  );
  afterEach(() => jest.useRealTimers());

  const ended = {
    frequency: "MONTHLY",
    startDate: "2024-01-01",
    id: "s",
    nextDueDate: "2027-01-01",
    endDate: "2026-12-31",
    isActive: false,
  };

  it("resumes an ended schedule when the period is extended", async () => {
    // From the first slot on or after today: no back-posting.
    expect(await run("2029-01-01", ended)).toEqual({
      endDate: "2028-12-31",
      isActive: true,
      nextDueDate: "2027-04-01",
    });
  });

  it("restores the loan-term end and resumes when the period is cleared", async () => {
    expect(await run(null, ended)).toEqual({
      endDate: "2053-12-01",
      isActive: true,
      nextDueDate: "2027-04-01",
    });
  });

  it("stops a schedule already past the new end", async () => {
    expect(
      await run("2026-06-01", { ...ended, endDate: null, isActive: true }),
    ).toEqual({ endDate: "2026-05-31", isActive: false });
  });

  it("leaves a schedule the user paused paused", async () => {
    expect(
      await run("2029-01-01", {
        ...ended,
        nextDueDate: "2025-01-01",
        isActive: false,
      }),
    ).toEqual({ endDate: "2028-12-31" });
  });
});
