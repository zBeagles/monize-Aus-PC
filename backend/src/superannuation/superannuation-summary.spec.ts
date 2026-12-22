import {
  assembleSuperannuationSummary,
  SummaryInput,
  SuperannuationSummary,
  SuperRoleCategories,
} from "./superannuation-summary";
import { SuperInvestmentYear } from "./super-earnings";
import { superannuationYear } from "./superannuation-year";

/**
 * The summary's arithmetic (docs/specs/superannuation.md section 5), starting
 * from the spec's worked example.
 */
describe("assembleSuperannuationSummary", () => {
  const roles: SuperRoleCategories = {
    employer: "cat-employer",
    salarySacrifice: "cat-sacrifice",
    personalConcessional: null,
    nonConcessional: "cat-nonconc",
    fees: "cat-fees",
    insurance: "cat-insurance",
    tax: null,
  };
  const fund = (
    id: string,
    currencyCode = "AUD",
    preservationDate: string | null = null,
    householdMemberId: string | null = null,
  ) => ({
    fundId: id,
    accountId: `acc-${id}`,
    accountName: `Fund ${id}`,
    currencyCode,
    preservationDate,
    householdMemberId,
    fundName: null as string | null,
    trackingMethod: "units" as const,
    balances: null as SuperInvestmentYear | null,
  });
  const base = (overrides: Partial<SummaryInput> = {}): SummaryInput => ({
    year: superannuationYear(2027),
    today: "2026-12-06",
    currencyCode: "AUD",
    concessionalCap: 32500,
    nonConcessionalCap: 130000,
    roles,
    funds: [fund("a")],
    members: [],
    categoryTotals: [],
    uncategorisedTransfers: [],
    ...overrides,
  });

  /** The single unassigned entry a household with no owners gets. */
  const household = (summary: SuperannuationSummary) => {
    expect(summary.people).toHaveLength(1);
    expect(summary.people[0].householdMemberId).toBeNull();
    return summary.people[0];
  };

  it("works the spec's example: room left, deductions as costs, transfers reported", () => {
    const summary = assembleSuperannuationSummary(
      base({
        categoryTotals: [
          { fundId: "a", categoryId: "cat-employer", amount: 18000 },
          { fundId: "a", categoryId: "cat-sacrifice", amount: 6000 },
          { fundId: "a", categoryId: "cat-fees", amount: -120 },
          { fundId: "a", categoryId: "cat-insurance", amount: -480 },
        ],
        uncategorisedTransfers: [{ fundId: "a", count: 1, amount: 5000 }],
      }),
    );
    const [a] = summary.funds;
    expect(a.amounts.employer).toBe(18000);
    expect(a.concessionalTotal).toBe(24000);
    expect(a.nonConcessionalTotal).toBe(0);
    expect(a.amounts.fees).toBe(120);
    expect(a.amounts.insurance).toBe(480);
    expect(a.deductionsTotal).toBe(600);
    expect(a.uncategorisedTransfersIn).toEqual({ count: 1, amount: 5000 });
    expect(household(summary).concessional).toEqual({
      cap: 32500,
      total: 24000,
      knownSubtotal: 24000,
      remaining: 8500,
      excludedAccountIds: [],
    });
    expect(household(summary).nonConcessional.remaining).toBe(130000);
    expect(summary.startDate).toBe("2026-07-01");
    expect(summary.endDate).toBe("2027-06-30");
  });

  it("names the roles nothing is counted for", () => {
    expect(assembleSuperannuationSummary(base()).unconfiguredRoles).toEqual([
      "personalConcessional",
      "tax",
    ]);
  });

  it("ignores a category no role names", () => {
    const summary = assembleSuperannuationSummary(
      base({
        categoryTotals: [{ fundId: "a", categoryId: "cat-other", amount: 999 }],
      }),
    );
    expect(household(summary).concessional.total).toBe(0);
    expect(summary.funds[0].deductionsTotal).toBe(0);
  });

  it("adds every fund's contributions against one cap and goes negative once over", () => {
    const summary = assembleSuperannuationSummary(
      base({
        funds: [fund("a"), fund("b")],
        categoryTotals: [
          { fundId: "a", categoryId: "cat-employer", amount: 20000.1 },
          { fundId: "b", categoryId: "cat-sacrifice", amount: 12500.2 },
        ],
      }),
    );
    expect(household(summary).concessional.total).toBe(32500.3);
    expect(household(summary).concessional.remaining).toBe(-0.3);
  });

  it("nets a refund against its own role", () => {
    const summary = assembleSuperannuationSummary(
      base({
        categoryTotals: [
          { fundId: "a", categoryId: "cat-fees", amount: 25 },
          { fundId: "a", categoryId: "cat-nonconc", amount: 1000 },
        ],
      }),
    );
    // A fee refund (positive) reduces the cost, here below zero.
    expect(summary.funds[0].amounts.fees).toBe(-25);
    expect(household(summary).nonConcessional.total).toBe(1000);
  });

  it("withholds a total a foreign-currency fund holds part of, and keeps the known part", () => {
    const summary = assembleSuperannuationSummary(
      base({
        funds: [fund("a"), fund("nz", "NZD")],
        categoryTotals: [
          { fundId: "a", categoryId: "cat-employer", amount: 10000 },
          { fundId: "nz", categoryId: "cat-employer", amount: 500 },
        ],
      }),
    );
    expect(household(summary).concessional).toEqual({
      cap: 32500,
      total: null,
      knownSubtotal: 10000,
      remaining: null,
      excludedAccountIds: ["acc-nz"],
    });
    // Nothing non-concessional anywhere: zero needs no rate.
    expect(household(summary).nonConcessional.total).toBe(0);
  });

  it("reads preservation against today, and an unset date as unknown", () => {
    const summary = assembleSuperannuationSummary(
      base({
        funds: [
          fund("a", "AUD", "2040-03-01"),
          fund("b", "AUD", "2026-12-06"),
          fund("c"),
        ],
      }),
    );
    expect(summary.funds.map((f) => f.preserved)).toEqual([true, false, null]);
  });

  describe("per person (section 5a)", () => {
    const members = [
      { id: "m-sam", name: "Sam" },
      { id: "m-alex", name: "Alex" },
    ];

    it("sets each person's caps against only their own funds, never added together", () => {
      const summary = assembleSuperannuationSummary(
        base({
          members,
          funds: [
            fund("alex1", "AUD", null, "m-alex"),
            fund("alex2", "AUD", null, "m-alex"),
            fund("sam", "AUD", null, "m-sam"),
          ],
          categoryTotals: [
            { fundId: "alex1", categoryId: "cat-employer", amount: 20000 },
            { fundId: "alex2", categoryId: "cat-sacrifice", amount: 14000 },
            { fundId: "sam", categoryId: "cat-employer", amount: 18000 },
            { fundId: "sam", categoryId: "cat-nonconc", amount: 5000 },
          ],
        }),
      );
      // Members in display order; no unassigned group when every fund is owned.
      expect(summary.people.map((p) => p.name)).toEqual(["Sam", "Alex"]);
      const [sam, alex] = summary.people;
      expect(sam.fundIds).toEqual(["sam"]);
      expect(sam.concessional.total).toBe(18000);
      expect(sam.concessional.remaining).toBe(14500);
      expect(sam.nonConcessional.total).toBe(5000);
      // Alex is over on their own, although the household total (52,000)
      // would read as under two caps (65,000) if added.
      expect(alex.fundIds).toEqual(["alex1", "alex2"]);
      expect(alex.concessional.total).toBe(34000);
      expect(alex.concessional.remaining).toBe(-1500);
      expect(alex.nonConcessional.total).toBe(0);
    });

    it("puts funds no one owns in their own group, last, and leaves out members with no fund", () => {
      const summary = assembleSuperannuationSummary(
        base({
          members,
          funds: [fund("alex", "AUD", null, "m-alex"), fund("loose")],
          categoryTotals: [
            { fundId: "loose", categoryId: "cat-employer", amount: 3000 },
          ],
        }),
      );
      expect(
        summary.people.map((p) => [p.householdMemberId, p.fundIds]),
      ).toEqual([
        ["m-alex", ["alex"]],
        [null, ["loose"]],
      ]);
      expect(summary.people[1].name).toBeNull();
      expect(summary.people[1].concessional.total).toBe(3000);
      expect(summary.people[0].concessional.total).toBe(0);
    });

    it("treats a fund naming an unknown member as unassigned", () => {
      const summary = assembleSuperannuationSummary(
        base({ members, funds: [fund("a", "AUD", null, "m-gone")] }),
      );
      expect(summary.people).toHaveLength(1);
      expect(summary.people[0].householdMemberId).toBeNull();
      expect(summary.people[0].fundIds).toEqual(["a"]);
    });

    it("keeps one person's foreign fund from withholding another person's total", () => {
      const summary = assembleSuperannuationSummary(
        base({
          members,
          funds: [
            fund("sam", "AUD", null, "m-sam"),
            fund("nz", "NZD", null, "m-alex"),
          ],
          categoryTotals: [
            { fundId: "sam", categoryId: "cat-employer", amount: 1000 },
            { fundId: "nz", categoryId: "cat-employer", amount: 500 },
          ],
        }),
      );
      const [sam, alex] = summary.people;
      expect(sam.concessional.total).toBe(1000);
      expect(alex.concessional.total).toBeNull();
      expect(alex.concessional.excludedAccountIds).toEqual(["acc-nz"]);
    });

    it("answers one empty unassigned group when there are no funds", () => {
      const summary = assembleSuperannuationSummary(
        base({ members, funds: [] }),
      );
      expect(summary.people).toEqual([
        expect.objectContaining({
          householdMemberId: null,
          fundIds: [],
          concessional: expect.objectContaining({ total: 0, remaining: 32500 }),
        }),
      ]);
    });
  });

  describe("funds with several investments (section 5b)", () => {
    const balances = (earnings: number | null): SuperInvestmentYear => ({
      opening: 100,
      earnings,
      closing: 110,
      lastStatementDate: null,
      returnPercent: null,
    });
    const investment = (
      id: string,
      fundName: string | null,
      b: SuperInvestmentYear | null,
      owner: string | null = null,
    ) => ({ ...fund(id, "AUD", null, owner), fundName, balances: b });

    it("totals a fund whose investments all state a balance", () => {
      const summary = assembleSuperannuationSummary(
        base({
          funds: [
            investment("a", "Aus", balances(10)),
            investment("b", "aus", balances(5)),
          ],
        }),
      );
      expect(summary.groups).toHaveLength(1);
      expect(summary.groups[0]).toEqual(
        expect.objectContaining({
          name: "Aus",
          fundIds: ["a", "b"],
          opening: 200,
          earnings: 15,
          closing: 220,
        }),
      );
    });

    it("withholds a total a unit investment or a missing statement leaves short", () => {
      const [mixed] = assembleSuperannuationSummary(
        base({
          funds: [
            investment("a", "Uni", balances(10)),
            investment("b", "Uni", null),
          ],
        }),
      ).groups;
      expect(mixed.opening).toBeNull();
      expect(mixed.closing).toBeNull();
      const [partial] = assembleSuperannuationSummary(
        base({
          funds: [
            investment("a", "Uni", balances(10)),
            investment("b", "Uni", balances(null)),
          ],
        }),
      ).groups;
      expect(partial.earnings).toBeNull();
      expect(partial.closing).toBe(220);
    });

    it("keeps two owners' funds of one name, and unnamed funds, apart", () => {
      const summary = assembleSuperannuationSummary(
        base({
          funds: [
            investment("a", "Aus", null, "m1"),
            investment("b", "Aus", null, "m2"),
            investment("c", null, null),
            investment("d", null, null),
          ],
        }),
      );
      expect(summary.groups).toHaveLength(4);
    });
  });
});
