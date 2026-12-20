import { replayPositionBasis } from "./position-basis-replay";
import {
  InvestmentAction,
  InvestmentTransaction,
} from "./entities/investment-transaction.entity";

describe("replayPositionBasis", () => {
  it("folds a sub-0.0001 acquisition into the position instead of snapping it away (M-5)", () => {
    const buy = (
      id: string,
      quantity: number,
      totalAmount: number,
      date: string,
    ) =>
      ({
        id,
        accountId: "acc1",
        securityId: "sec1",
        action: InvestmentAction.BUY,
        transactionDate: date,
        quantity,
        price: totalAmount / quantity,
        totalAmount,
        commission: 0,
        exchangeRate: 1,
      }) as unknown as InvestmentTransaction;

    const { positions } = replayPositionBasis(
      [buy("t1", 0.00005, 5, "2024-01-10"), buy("t2", 1, 100, "2024-01-11")],
      {
        settlement: {
          own: new Map(),
          brokerage: new Map([["acc1", "USD"]]),
        },
        orphanTransferIn: "own_row",
      },
    );

    const position = positions.get("acc1:sec1");
    expect(position?.quantity).toBeCloseTo(1.00005, 8);
    expect(position?.costBasis).toBe(105);
  });
});

describe("replayPositionBasis: COST_BASE_ADJUSTMENT (docs/specs/amit-cost-base-adjustment.md)", () => {
  const row = (
    id: string,
    action: InvestmentAction,
    date: string,
    quantity: number | null,
    totalAmount: number,
  ) =>
    ({
      id,
      accountId: "acc1",
      securityId: "sec1",
      action,
      transactionDate: date,
      quantity,
      price: quantity ? totalAmount / quantity : null,
      totalAmount,
      commission: 0,
      exchangeRate: 1,
      security: { currencyCode: "AUD" },
    }) as unknown as InvestmentTransaction;
  const options = {
    settlement: { own: new Map(), brokerage: new Map([["acc1", "AUD"]]) },
    orphanTransferIn: "own_row" as const,
  };

  it.each([
    [-37.5, 9962.5],
    [12, 10012],
    [-25.5, 9974.5],
  ])("an adjustment of %p leaves a basis of %p", (amount, basis) => {
    const { positions } = replayPositionBasis(
      [
        row("b", InvestmentAction.BUY, "2025-08-01", 100, 10000),
        row(
          "a",
          InvestmentAction.COST_BASE_ADJUSTMENT,
          "2026-06-30",
          null,
          amount,
        ),
      ],
      options,
    );
    expect(positions.get("acc1:sec1")?.quantity).toBe(100);
    expect(positions.get("acc1:sec1")?.costBasis).toBeCloseTo(basis, 8);
  });

  it("a decrease beyond the basis is a gain on its date, and a later sale measures from what is left", () => {
    const adjustment = row(
      "a",
      InvestmentAction.COST_BASE_ADJUSTMENT,
      "2026-06-30",
      null,
      -30,
    );
    const { positions, steps } = replayPositionBasis(
      [row("b", InvestmentAction.BUY, "2025-08-01", 10, 20), adjustment],
      options,
    );
    expect(positions.get("acc1:sec1")?.costBasis).toBe(0);
    expect(steps.get(adjustment)?.disposal).toMatchObject({
      basisRelieved: 20,
      proceeds: 30,
      realizedGain: 10,
    });
  });

  it("a later sale realizes against the adjusted basis", () => {
    const sale = row("s", InvestmentAction.SELL, "2026-08-01", 100, 11000);
    const { steps } = replayPositionBasis(
      [
        row("b", InvestmentAction.BUY, "2025-08-01", 100, 10000),
        row(
          "a",
          InvestmentAction.COST_BASE_ADJUSTMENT,
          "2026-06-30",
          null,
          -37.5,
        ),
        sale,
      ],
      options,
    );
    expect(steps.get(sale)?.disposal?.realizedGain).toBeCloseTo(1037.5, 8);
  });
});
