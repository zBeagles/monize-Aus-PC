import { BadRequestException } from "@nestjs/common";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import { defaultFireInputs } from "./fire-defaults";
import {
  FireTrackingService,
  fingerprintOf,
  spendingWindow,
  toPoints,
} from "./fire-tracking.service";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);

describe("spendingWindow", () => {
  it("averages the last twelve whole months", () => {
    expect(spendingWindow("2026-12-22", "2020-05-04")).toEqual({
      from: "2025-12-01",
      to: "2026-11-30",
      months: 12,
    });
  });

  it("starts at the first whole month recorded", () => {
    expect(spendingWindow("2026-12-22", "2026-09-15")).toEqual({
      from: "2026-10-01",
      to: "2026-11-30",
      months: 2,
    });
    expect(spendingWindow("2026-12-22", "2026-09-01")?.months).toBe(3);
  });

  it("crosses the year and has no window before a whole month", () => {
    expect(spendingWindow("2027-01-03", "2026-12-01")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
      months: 1,
    });
    expect(spendingWindow("2026-12-22", "2026-11-02")).toBeNull();
    expect(spendingWindow("2026-12-22", null)).toBeNull();
  });
});

describe("toPoints", () => {
  it("marks a month whose assumptions differ from the one before", () => {
    const row = (month: string, inputsFingerprint: string) => ({
      month,
      inputsFingerprint,
      fireYear: 2040,
      fundsRunOutYear: null,
    });
    expect(
      toPoints([
        row("2026-10-01", "a"),
        row("2026-11-01", "a"),
        row("2026-12-01", "b"),
      ]).map((p) => [p.month, p.assumptionsChanged]),
    ).toEqual([
      ["2026-10", false],
      ["2026-11", false],
      ["2026-12", true],
    ]);
  });

  it("hashes different assumptions differently", () => {
    const inputs = defaultFireInputs();
    expect(fingerprintOf(inputs)).toBe(fingerprintOf(defaultFireInputs()));
    // It moves nothing recorded, so changing it is not a changed plan.
    expect(fingerprintOf({ ...inputs, safeWithdrawalRate: 0.03 })).toBe(
      fingerprintOf(inputs),
    );
    expect(fingerprintOf({ ...inputs, annualExpenses: 1 })).not.toBe(
      fingerprintOf(inputs),
    );
  });
});

describe("FireTrackingService.recordProgress", () => {
  it("names a scenario it could not project and still records the rest", async () => {
    const { dataSource, manager } = createScopedDbMocks([]);
    manager.query.mockResolvedValue([]);
    manager.getRepository.mockReturnValue({
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    });
    const inputs = defaultFireInputs();
    const project = jest
      .fn()
      .mockRejectedValueOnce(new BadRequestException("ABC has no price"))
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({
        summary: { fireYear: 2040, fundsRunOutYear: null },
      });
    const service = new FireTrackingService(
      dataSource as never,
      {
        findAll: async () =>
          ["a", "b", "c"].map((id) => ({ id, name: id, inputs })),
        project,
      } as never,
      {} as never,
    );
    const report = await service.recordProgress("user-1");
    expect(report.notRecorded).toEqual([
      { scenarioId: "a", name: "a", reason: "ABC has no price" },
      { scenarioId: "b", name: "b", reason: null },
    ]);
    const writes = manager.query.mock.calls.filter(([sql]) =>
      String(sql).includes("INSERT INTO fire_progress"),
    );
    expect(writes).toHaveLength(1);
    expect(writes[0][1].slice(0, 2)).toEqual(["user-1", "c"]);
  });
});
