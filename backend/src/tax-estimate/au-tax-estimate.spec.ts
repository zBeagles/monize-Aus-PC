import { defaultFireInputs } from "../fire/fire-defaults";
import {
  estimateTax,
  lowIncomeOffsets,
  medicareLevy,
  medicareSurcharge,
  studyLoanRepayment,
} from "./au-tax-estimate";
import { TAX_YEAR_RATES } from "./au-tax-rates";
import {
  defaultTaxEstimateInputs,
  LedgerTaxFigures,
  TaxEstimateInputs,
} from "./tax-estimate.types";

const FY2026 = TAX_YEAR_RATES[2026];
const FY2027 = TAX_YEAR_RATES[2027];

const ledger = (part: Partial<LedgerTaxFigures> = {}): LedgerTaxFigures => ({
  categoryIncome: 0,
  statementIncome: 0,
  recordedDeductions: 0,
  recordedWithheld: 0,
  frankingCredits: 0,
  tfnWithheld: 0,
  foreignTaxOffset: 0,
  ...part,
});
const inputs = (part: Partial<TaxEstimateInputs> = {}): TaxEstimateInputs => ({
  ...defaultTaxEstimateInputs(),
  ...part,
});

describe("estimateTax", () => {
  it("matches the spec's worked example", () => {
    const result = estimateTax(
      ledger({
        categoryIncome: 90000,
        statementIncome: 1000,
        recordedDeductions: 2000,
        recordedWithheld: 20000,
        frankingCredits: 300,
      }),
      inputs(),
      FY2026,
      1,
    );
    expect(result).toMatchObject({
      income: 91000,
      taxableIncome: 89000,
      incomeTax: 17488,
      lowIncomeOffset: 0,
      medicareLevy: 1780,
      totalTax: 19268,
      totalPaid: 20300,
      balance: -1032,
    });
  });

  it("holds the same 2026-27 brackets as the FIRE planner's defaults", () => {
    const fire = defaultFireInputs().taxBrackets.filter((b) => b.rate > 0);
    expect(FY2027.brackets).toEqual(fire);
  });

  it("scales recorded figures only", () => {
    const result = estimateTax(
      ledger({
        categoryIncome: 30000,
        statementIncome: 500,
        recordedDeductions: 100,
        recordedWithheld: 6000,
      }),
      inputs({ extraIncome: 1000, extraTaxWithheld: 50 }),
      FY2026,
      2,
    );
    expect(result.categoryIncome).toBe(60000);
    expect(result.recordedDeductions).toBe(200);
    expect(result.income).toBe(61500);
    expect(result.taxWithheld).toBe(12050);
  });

  it("tops work expenses up to the standard deduction from 2026-27", () => {
    const run = (part: Partial<TaxEstimateInputs>, deductions = 400) =>
      estimateTax(
        ledger({ categoryIncome: 50000, recordedDeductions: deductions }),
        inputs(part),
        FY2027,
        1,
      ).standardDeductionTopUp;
    expect(run({})).toBe(600);
    expect(run({ workRelatedDeductions: 0 })).toBe(1000);
    expect(run({}, 1500)).toBe(0);
    expect(run({ extraDeductions: 800 }, 0)).toBe(200);
    expect(run({ earnsWages: false })).toBe(0);
  });

  it("cuts the low income offset in two steps and never below the tax", () => {
    expect(lowIncomeOffsets(37500, FY2026.offsets)).toBe(700);
    expect(lowIncomeOffsets(45000, FY2026.offsets)).toBe(325);
    expect(lowIncomeOffsets(66667, FY2026.offsets)).toBe(0);
    const small = estimateTax(
      ledger({ categoryIncome: 19000 }),
      inputs(),
      FY2026,
      1,
    );
    expect(small.lowIncomeOffset).toBe(small.incomeTax);
    expect(small.totalTax).toBe(0);
  });

  it("phases the Medicare levy in", () => {
    expect(medicareLevy(28011, FY2026)).toBe(0);
    expect(medicareLevy(30011, FY2026)).toBe(200);
    expect(medicareLevy(40000, FY2026)).toBe(800);
  });

  it("charges the surcharge only without cover, by single or family tier", () => {
    const uncovered = { privateHospitalCover: false };
    expect(medicareSurcharge(120000, inputs(), FY2027)).toBe(0);
    expect(medicareSurcharge(120000, inputs(uncovered), FY2027)).toBe(1200);
    expect(
      medicareSurcharge(
        120000,
        inputs({ ...uncovered, hasSpouse: true, spouseIncome: 80000 }),
        FY2027,
      ),
    ).toBe(0);
    expect(
      medicareSurcharge(
        120000,
        inputs({ ...uncovered, hasSpouse: true, spouseIncome: 100000 }),
        FY2027,
      ),
    ).toBe(1200);
  });

  it("repays a study loan by band, whole-income above the top, capped", () => {
    const loan = { studyLoan: true };
    expect(studyLoanRepayment(67000, inputs(loan), FY2026)).toBe(0);
    expect(studyLoanRepayment(100000, inputs(loan), FY2026)).toBe(4950);
    expect(studyLoanRepayment(150000, inputs(loan), FY2026)).toBe(12950);
    expect(studyLoanRepayment(200000, inputs(loan), FY2026)).toBe(20000);
    expect(
      studyLoanRepayment(
        200000,
        inputs({ ...loan, studyLoanBalance: 500 }),
        FY2026,
      ),
    ).toBe(500);
  });

  it("limits the foreign tax offset and refunds franking credits", () => {
    const result = estimateTax(
      ledger({ frankingCredits: 90, foreignTaxOffset: 50 }),
      inputs(),
      FY2026,
      1,
    );
    expect(result.foreignTaxOffset).toBe(0);
    expect(result.balance).toBe(-90);
  });

  it("holds rates for every year from FY2000 to FY2027", () => {
    for (let year = 2000; year <= 2027; year++) {
      const rates = TAX_YEAR_RATES[year];
      expect(rates.brackets.length).toBeGreaterThan(3);
      expect(rates.medicareLowerThreshold).toBeGreaterThan(13000);
    }
    expect(TAX_YEAR_RATES[1999]).toBeUndefined();
  });

  it("taxes a past year on that year's rules", () => {
    const run = (year: number, income: number) =>
      estimateTax(
        ledger({ categoryIncome: income }),
        inputs(),
        TAX_YEAR_RATES[year],
        1,
      );
    // FY2008: 15% to 30,000, 30% to 50,000; levy 1.5%.
    expect(run(2008, 50000)).toMatchObject({
      incomeTax: 9600,
      medicareLevy: 750,
      lowIncomeOffset: 0,
    });
    // FY2022: the low and middle income offset at its full 1,500.
    expect(run(2022, 60000).lowIncomeOffset).toBe(1600);
    expect(lowIncomeOffsets(130000, TAX_YEAR_RATES[2022].offsets)).toBe(0);
    // FY2012 flood levy and FY2016 budget repair levy.
    expect(run(2012, 150000).otherLevies).toBe(750);
    expect(run(2016, 200000).otherLevies).toBe(400);
  });

  it("refunds excess franking credits from FY2001 only", () => {
    const run = (year: number) =>
      estimateTax(
        ledger({ categoryIncome: 1000, frankingCredits: 500 }),
        inputs(),
        TAX_YEAR_RATES[year],
        1,
      );
    expect(run(2000)).toMatchObject({ frankingCredits: 0, balance: 0 });
    expect(run(2001)).toMatchObject({ frankingCredits: 500, balance: -500 });
  });

  it("leaves super and losses out of the surcharge test before FY2010", () => {
    const answers = inputs({
      privateHospitalCover: false,
      reportableSuper: 20000,
    });
    expect(medicareSurcharge(40000, answers, TAX_YEAR_RATES[2008])).toBe(0);
    expect(medicareSurcharge(60000, answers, TAX_YEAR_RATES[2010])).toBe(600);
  });
});
