import { TAX_YEAR_RATES } from "./au-tax-rates";
import { BadRequestException } from "@nestjs/common";
import { TaxEstimateService } from "./tax-estimate.service";
import { defaultTaxEstimateInputs } from "./tax-estimate.types";
import {
  createScopedDbMocks,
  ManagerMock,
} from "../test-helpers/scoped-db-testing";
import { Category } from "../categories/entities/category.entity";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import { todayYMD } from "../common/date-utils";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);
jest.mock("../common/date-utils", () => ({
  ...jest.requireActual("../common/date-utils"),
  todayYMD: jest.fn(),
}));

const summary = (part: Record<string, unknown> = {}) => ({
  financialYear: 2027,
  financialYearStartMonth: 7,
  startDate: "2026-07-01",
  endDate: "2027-06-30",
  currency: "AUD",
  missingCurrencies: [],
  totals: { income: 45500, deductible: 0 },
  taxStatements: { complete: true, assessableIncome: 500, figures: {} },
  ...part,
});

describe("TaxEstimateService", () => {
  let manager: ManagerMock;
  let taxReports: { getTaxSummary: jest.Mock };
  let members: { count: jest.Mock };
  let categories: { count: jest.Mock; find: jest.Mock };
  let stored: Record<string, unknown>;
  let service: TaxEstimateService;
  let firstDate: string | null;
  let carry: { getYear: jest.Mock };

  beforeEach(() => {
    stored = {};
    firstDate = "2009-03-01";
    members = { count: jest.fn().mockResolvedValue(0) };
    categories = {
      count: jest.fn().mockResolvedValue(1),
      find: jest.fn().mockResolvedValue([{ id: "c1" }]),
    };
    const mocks = createScopedDbMocks([
      [HouseholdMember, members],
      [Category, categories],
    ]);
    manager = mocks.manager;
    manager.query.mockImplementation(async (sql: string) =>
      sql.includes("first_date")
        ? [{ first_date: firstDate }]
        : [{ tax_estimate_inputs: stored }],
    );
    taxReports = { getTaxSummary: jest.fn().mockResolvedValue(summary()) };
    carry = { getYear: jest.fn().mockResolvedValue({ people: [] }) };
    service = new TaxEstimateService(
      mocks.dataSource as never,
      taxReports as never,
      carry as never,
    );
    // 184 of 365 days elapsed.
    (todayYMD as jest.Mock).mockReturnValue("2026-12-31");
  });

  const person = (part: Record<string, unknown>) => ({
    people: [
      {
        householdMemberId: null,
        cap: 32500,
        availableCap: 32500,
        contributed: 10000,
        ...part,
      },
    ],
  });
  const highIncome = (inputs: Record<string, unknown> = {}) => {
    (todayYMD as jest.Mock).mockReturnValue("2027-08-01");
    stored = { "2027:self": { year: 2027, memberId: null, inputs } };
    taxReports.getTaxSummary.mockResolvedValue(
      summary({ totals: { income: 260500, deductible: 0 } }),
    );
  };

  it("works out Division 293 from the recorded contributions, apart from the bill", async () => {
    highIncome();
    carry.getYear.mockResolvedValue(person({ contributed: 40000 }));
    const result = await service.getEstimate("u1", 2027);
    // Only what is within the available cap counts.
    expect(result.division293).toMatchObject({
      contributions: 32500,
      typed: false,
      recorded: 40000,
      tax: 4875,
    });
    carry.getYear.mockResolvedValue({ people: [] });
    const without = await service.getEstimate("u1", 2027);
    expect(without.division293).toMatchObject({
      contributions: null,
      tax: null,
    });
    expect(without.estimate?.totalTax).toBe(result.estimate?.totalTax);
  });

  it("leaves Division 293 unknown past the cap with no carry-forward figure", async () => {
    highIncome();
    carry.getYear.mockResolvedValue(
      person({ contributed: 40000, availableCap: null }),
    );
    const result = await service.getEstimate("u1", 2027);
    expect(result.division293?.tax).toBeNull();
  });

  it("uses the typed contributions", async () => {
    highIncome({ concessionalContributions: 1000 });
    const result = await service.getEstimate("u1", 2027);
    expect(result.division293).toMatchObject({ typed: true, tax: 150 });
    expect(carry.getYear).not.toHaveBeenCalled();
  });

  it("projects the year in progress from the days elapsed", async () => {
    const result = await service.getEstimate("u1");
    expect(result.projection).toEqual({ daysElapsed: 184, daysInYear: 365 });
    expect(result.estimate?.categoryIncome).toBe(89266.3);
    expect(result.estimate?.statementIncome).toBe(500);
    expect(result.saved).toBe(false);
  });

  it("does not scale a finished year", async () => {
    (todayYMD as jest.Mock).mockReturnValue("2027-08-01");
    const result = await service.getEstimate("u1", 2027);
    expect(result.projection).toBeNull();
    expect(result.estimate?.categoryIncome).toBe(45000);
  });

  it("re-reads the summary with the saved withheld categories", async () => {
    stored = {
      "2027:self": {
        year: 2027,
        memberId: null,
        inputs: { withheldCategoryIds: ["c1", "deleted"] },
      },
    };
    taxReports.getTaxSummary.mockResolvedValue(summary({ taxWithheld: 1000 }));
    const result = await service.getEstimate("u1");
    expect(taxReports.getTaxSummary).toHaveBeenLastCalledWith(
      "u1",
      2027,
      undefined,
      { withheldCategoryIds: ["c1"], through: "2026-12-31" },
    );
    expect(result.saved).toBe(true);
    expect(result.estimate?.taxWithheld).toBe(1983.7);
  });

  it("finds a person's answers after a restore gave them a new id", async () => {
    members.count.mockResolvedValue(1);
    stored = {
      "2027:old-id": {
        year: 2027,
        memberId: "new-id",
        inputs: { studyLoan: true },
      },
    };
    const result = await service.getEstimate("u1", 2027, "new-id");
    expect(result.saved).toBe(true);
    expect(result.inputs.studyLoan).toBe(true);
  });

  it("counts only rows up to today when projecting", async () => {
    await service.getEstimate("u1");
    expect(taxReports.getTaxSummary).toHaveBeenLastCalledWith(
      "u1",
      2027,
      undefined,
      { withheldCategoryIds: [], through: "2026-12-31" },
    );
  });

  it("copies last year's answers without its amounts", async () => {
    stored = {
      "2026:self": {
        year: 2026,
        memberId: null,
        inputs: { studyLoan: true, extraIncome: 500, hasSpouse: true },
      },
    };
    const result = await service.getEstimate("u1");
    expect(result.saved).toBe(false);
    expect(result.inputs).toMatchObject({
      studyLoan: true,
      hasSpouse: true,
      extraIncome: 0,
    });
  });

  it.each([
    ["unsupportedYear", { financialYear: 1999 }],
    ["financialYearNotJuly", { financialYearStartMonth: 1 }],
    ["currencyNotAud", { currency: "USD" }],
    ["notStarted", { startDate: "2027-07-01", financialYear: 2027 }],
    ["missingRates", { totals: { income: null, deductible: 0 } }],
    ["missingRates", { taxStatements: { complete: false, figures: {} } }],
  ])("withholds the figures: %s", async (status, part) => {
    taxReports.getTaxSummary.mockResolvedValue(summary(part));
    const result = await service.getEstimate("u1");
    expect(result.estimate).toBeNull();
    expect(result.unavailable?.status).toBe(status);
  });

  it("offers years back to the first record, no earlier than FY2000", async () => {
    expect((await service.getEstimate("u1")).firstYear).toBe(2009);
    firstDate = "1994-01-01";
    expect((await service.getEstimate("u1")).firstYear).toBe(2000);
    firstDate = null;
    expect((await service.getEstimate("u1")).firstYear).toBe(2027);
  });

  it("uses the owner's brackets for the year", async () => {
    stored = {
      "rates:2027": {
        year: 2027,
        rates: {
          brackets: [{ threshold: 0, rate: 0.5 }],
          medicareLevyRate: 0,
          medicareLowerThreshold: 28011,
        },
      },
    };
    (todayYMD as jest.Mock).mockReturnValue("2027-08-01");
    const result = await service.getEstimate("u1", 2027);
    expect(result.rates?.custom).toBe(true);
    // 45,500 less the 1,000 standard deduction, at 50%.
    expect(result.estimate?.incomeTax).toBe(22250);
  });

  it("removes a year's brackets to go back to the legislated ones", async () => {
    await service.saveRates("u1", 2027, null);
    const [sql, params] = manager.query.mock.calls[0];
    expect(sql).toContain("tax_estimate_inputs - $2");
    expect(params).toEqual(["u1", "rates:2027"]);
  });

  it("stores no override for brackets equal to the legislated ones", async () => {
    const { brackets, medicareLevyRate, medicareLowerThreshold } =
      TAX_YEAR_RATES[2027];
    await service.saveRates("u1", 2027, {
      brackets: [...brackets].reverse(),
      medicareLevyRate,
      medicareLowerThreshold,
    });
    expect(manager.query.mock.calls[0][0]).toContain(
      "tax_estimate_inputs - $2",
    );
  });

  it("asks for a person when the household has members", async () => {
    members.count.mockResolvedValue(2);
    const result = await service.getEstimate("u1");
    expect(result.unavailable?.status).toBe("choosePerson");
  });

  it("merges one year's answers into the column", async () => {
    await service.saveInputs("u1", defaultTaxEstimateInputs(), 2027);
    const [sql, params] = manager.query.mock.calls[0];
    expect(sql).toContain("||");
    expect(Object.keys(JSON.parse(params[1]))).toEqual(["2027:self"]);
  });

  it("refuses another user's category before writing", async () => {
    categories.count.mockResolvedValue(0);
    await expect(
      service.saveInputs(
        "u1",
        { ...defaultTaxEstimateInputs(), withheldCategoryIds: ["x"] },
        2027,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(manager.query).not.toHaveBeenCalled();
  });
});
