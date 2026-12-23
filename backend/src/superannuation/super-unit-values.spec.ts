import { AccountBalancesReportService } from "../accounts/account-balances-report.service";
import { readSuperUnitValues } from "./super-unit-values";

const row = (accountId: string, overrides: Record<string, unknown> = {}) => ({
  accountId,
  balance: 0,
  marketValue: 0,
  unpricedHoldingsCount: 0,
  missingRatePairs: [],
  approximatedPriceCount: 0,
  approximatedRatePairs: [],
  ...overrides,
});

describe("readSuperUnitValues", () => {
  const pair = { id: "f1", accountId: "brk", cashAccountId: "cash" };
  const solo = { id: "f2", accountId: "solo", cashAccountId: null };

  const report = (byDate: Record<string, unknown[]>) => {
    const getBalancesAsOf = jest.fn((_u: string, date: string) =>
      Promise.resolve({ accounts: byDate[date] }),
    );
    return {
      getBalancesAsOf,
      service: { getBalancesAsOf } as unknown as AccountBalancesReportService,
    };
  };

  const read = (service: AccountBalancesReportService) =>
    readSuperUnitValues(
      service,
      "user-1",
      [pair, solo],
      "2025-06-30",
      "2026-06-30",
    );

  it("adds the cash half to the holdings, and derives no earnings", async () => {
    const { service, getBalancesAsOf } = report({
      "2025-06-30": [
        row("brk", { marketValue: 1000 }),
        row("cash", { balance: 10 }),
        row("solo", { balance: 5, marketValue: 100 }),
      ],
      "2026-06-30": [
        row("brk", { marketValue: 1100 }),
        row("cash", { balance: 10 }),
        row("solo", { balance: 5, marketValue: 120 }),
      ],
    });
    const result = await read(service);
    expect(result.get("f1")).toEqual(
      expect.objectContaining({ opening: 1010, closing: 1110 }),
    );
    expect(result.get("f2")).toEqual(
      expect.objectContaining({
        opening: 105,
        closing: 125,
        earnings: null,
        returnPercent: null,
      }),
    );
    // Restricted to the funds' own accounts.
    expect(getBalancesAsOf).toHaveBeenCalledWith(
      "user-1",
      "2025-06-30",
      [],
      ["brk", "cash", "solo"],
    );
  });

  it("withholds a value that cannot be measured and says why", async () => {
    const rows = [
      row("brk", { marketValue: null, unpricedHoldingsCount: 1 }),
      row("cash"),
      row("solo", {
        marketValue: null,
        missingRatePairs: ["USD->AUD"],
        approximatedPriceCount: 1,
      }),
    ];
    const { service } = report({ "2025-06-30": rows, "2026-06-30": rows });
    const result = await read(service);
    expect(result.get("f1")).toEqual(
      expect.objectContaining({
        closing: null,
        valuation: {
          missingPrice: true,
          missingRatePairs: [],
          approximate: false,
        },
      }),
    );
    expect(result.get("f2")?.valuation).toEqual({
      missingPrice: false,
      missingRatePairs: ["USD->AUD"],
      approximate: true,
    });
  });

  it("reads nothing with no unit-tracked investment", async () => {
    const { service, getBalancesAsOf } = report({});
    await expect(
      readSuperUnitValues(service, "u", [], "2025-06-30", "2026-06-30"),
    ).resolves.toEqual(new Map());
    expect(getBalancesAsOf).not.toHaveBeenCalled();
  });
});
