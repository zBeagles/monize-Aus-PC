import { holdingYears, HoldingRow } from "./holding-years";
import { InvestmentAction } from "../securities/entities/investment-transaction.entity";

const row = (
  accountId: string,
  action: keyof typeof InvestmentAction,
  quantity: number,
  transactionDate: string,
): HoldingRow => ({
  accountId,
  securityId: "sec",
  action: InvestmentAction[action],
  quantity,
  transactionDate,
  createdAt: new Date(transactionDate),
});

describe("holdingYears", () => {
  const years = (rows: HoldingRow[]) =>
    Object.fromEntries(
      holdingYears(rows, 7, 2027).map((p) => [p.accountId, p.financialYears]),
    );

  it("counts a year that ends holding units, and the year they are sold", () => {
    expect(
      years([
        row("a", "BUY", 10, "2023-08-01"),
        row("a", "SELL", 10, "2025-09-01"),
      ]),
    ).toEqual({ a: [2024, 2025, 2026] });
  });

  it("follows transferred units to the account that received them", () => {
    expect(
      years([
        row("a", "BUY", 10, "2024-08-01"),
        row("b", "TRANSFER_IN", 10, "2025-09-01"),
        row("a", "TRANSFER_OUT", 10, "2025-09-01"),
      ]),
    ).toEqual({ a: [2025], b: [2026, 2027] });
  });

  it("counts a partial sale and leaves out removed units", () => {
    expect(
      years([
        row("a", "BUY", 10, "2025-08-01"),
        row("a", "SELL", 4, "2026-08-01"),
        row("a", "REMOVE_SHARES", 6, "2026-09-01"),
      ]),
    ).toEqual({ a: [2026] });
  });
});
