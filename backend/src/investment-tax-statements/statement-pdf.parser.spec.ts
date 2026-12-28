import { readStatementRows } from "./statement-pdf.parser";

// Made-up figures; no real statement is committed.
const ROWS = [
  "AMIT Member Annual Statement for the year ended 30 June 2026",
  "Example Australian Shares ETF (XMPL)",
  "Share of net income from trusts 13U $40.00",
  "Franked distributions from trusts 13C 150.00",
  "Share of franking credits 13Q 51.43",
  "Share of credit for TFN amounts withheld 13R",
  "Net capital gain 18A $20",
  "18H Total current year capital gains 1,040.00",
  "Assessable foreign source income 20E 5.00",
  "Foreign income tax offset 20O 0.75",
  "AMIT cost base net amount - excess (decrease) $12.34",
  "AMIT cost base net amount - shortfall (increase) $0.00",
];

describe("readStatementRows", () => {
  it("reads each labelled figure, the year and the codes", () => {
    const reading = readStatementRows(ROWS);
    expect(reading.amounts).toEqual({
      nonPrimaryProductionIncome: 40,
      frankedDistributions: 150,
      frankingCredits: 51.43,
      netCapitalGain: 20,
      totalCapitalGains: 1040,
      assessableForeignIncome: 5,
      foreignIncomeTaxOffset: 0.75,
      amitCostBaseDecrease: 12.34,
      amitCostBaseIncrease: 0,
    });
    expect(reading.unclear).toEqual([]);
    expect(reading.financialYear).toBe(2026);
    expect(reading.codes).toContain("XMPL");
  });

  it("leaves a figure unset rather than guess", () => {
    const reading = readStatementRows([
      "Franked distributions 13C 100.00 150.00",
      "Net capital gain 18A 20.00",
      "Net capital gain 18A 25.00",
      "Foreign income tax offset 20O (3.00)",
      "AMIT cost base excess or shortfall 4.00",
      "Total 13U and 13Q 9.00",
    ]);
    expect(reading.amounts).toEqual({});
    expect(reading.unclear).toEqual([
      "nonPrimaryProductionIncome",
      "frankedDistributions",
      "frankingCredits",
      "netCapitalGain",
      "foreignIncomeTaxOffset",
    ]);
    expect(reading.financialYear).toBeNull();
  });

  it("reads the iShares layout: a tax return summary, then components", () => {
    const reading = readStatementRows([
      "ATTRIBUTION MANAGED INVESTMENT TRUST MEMBER ANNUAL TAX STATEMENT FOR YEAR ENDED 30 JUNE 2026",
      "Share of non-primary production income 13U $1.01",
      "Share of credit for foreign resident withholding amounts 13A $0.00",
      "Net capital gain 18A $20.00",
      "Total current year capital gains 18H $40.00",
      "Assessable foreign source income 20E $90.00",
      "Other net foreign source income 20M $90.00",
      "Foreign income tax offset 20O $9.00",
      "Australian franking credits from a New Zealand franking company 20F $0.00",
      "Franked distributions $0.00 $0.00",
      "Net capital gain $20.00",
      "AMIT cost base net amount - excess (reduce cost base) $0.00",
      "AMIT cost base net amount - shortfall (increase cost base) $30.00",
      "Less TFN amounts withheld $0.00",
    ]);
    expect(reading.amounts).toEqual({
      nonPrimaryProductionIncome: 1.01,
      netCapitalGain: 20,
      totalCapitalGains: 40,
      assessableForeignIncome: 90,
      otherNetForeignIncome: 90,
      foreignIncomeTaxOffset: 9,
      amitCostBaseDecrease: 0,
      amitCostBaseIncrease: 30,
    });
    expect(reading.unclear).toEqual([]);
    expect(reading.financialYear).toBe(2026);
  });

  it("reads the Betashares layout: amount before the label code", () => {
    const reading = readStatementRows([
      "for the year ended 30 June 2026",
      "Share of net income from trusts, less net capital gains, foreign income and $300.10 13U",
      "franked distributions",
      "Franked distribution from trusts $1,000.20 13C",
      "Foreign income tax offset* $12.00 20O",
      "Australian franking credits from a New Zealand franking company $3.00 20F",
      "AMIT cost base net amount - excess (decrease cost base) $0.00",
      "AMIT cost base net amount - shortfall (increase cost base) $700.00",
    ]);
    expect(reading.amounts).toEqual({
      nonPrimaryProductionIncome: 300.1,
      frankedDistributions: 1000.2,
      foreignIncomeTaxOffset: 12,
      amitCostBaseDecrease: 0,
      amitCostBaseIncrease: 700,
    });
    expect(reading.unclear).toEqual([]);
  });

  it("reads the Vanguard layout: the code before the amount", () => {
    const reading = readStatementRows([
      "ANNUAL TAX STATEMENT FOR YEAR ENDED 30 JUNE 2025",
      "Net capital gain 18A $2.00",
      "Assessable foreign source income 20E $50.00",
      "Assessable foreign source income $8.00 $50.00",
      "AMIT cost base net amount - excess (reduce cost base) $0.25",
      "AMIT cost base net amount - shortfall (increase cost base) $0.00",
    ]);
    expect(reading.amounts).toEqual({
      netCapitalGain: 2,
      assessableForeignIncome: 50,
      amitCostBaseDecrease: 0.25,
      amitCostBaseIncrease: 0,
    });
    expect(reading.financialYear).toBe(2025);
  });

  it("never reads a year, a note number or a glued or marked amount wrongly", () => {
    const reading = readStatementRows([
      "AMIT cost base increase for the year ended 30 June 2026",
      "Show your franking credits at 13Q see note 3",
      "Franked distributions 13C $12.00* 0.00",
      "Net capital gain 18A $12.001",
      "Assessable foreign source income 20E $(9.00)",
      "Foreign income tax offset 20O 9.00-",
      "Share of net income 13U $5.00*",
    ]);
    expect(reading.amounts).toEqual({ nonPrimaryProductionIncome: 5 });
    expect(reading.unclear).toEqual([
      "frankedDistributions",
      "netCapitalGain",
      "assessableForeignIncome",
      "foreignIncomeTaxOffset",
    ]);
  });
});
