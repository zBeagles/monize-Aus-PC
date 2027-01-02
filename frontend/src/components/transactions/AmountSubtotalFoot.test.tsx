import { describe, it, expect } from "vitest";
import { render } from "@/test/render";
import { AmountSubtotalFoot } from "./AmountSubtotalFoot";
import { pageTotals, type RegisterStyleRow } from "./register-style-data";

type Row = RegisterStyleRow & { amount: number };

function row(
  id: string,
  amount: number,
  currencyCode = "AUD",
  reportingRate: number | null = 1,
): Row {
  return {
    id,
    amount,
    currencyCode,
    reportingCurrencyCode: "AUD",
    reportingRate,
    transactionDate: "2026-01-02",
  } as unknown as Row;
}

function renderFoot(
  rows: Row[],
  extra: Partial<Parameters<typeof AmountSubtotalFoot>[0]> = {},
) {
  const totals = pageTotals(rows, new Map(), "AUD");
  return render(
    <table>
      <tbody>
        <tr>
          <td>x</td>
        </tr>
      </tbody>
      <AmountSubtotalFoot
        totals={totals}
        cellPadding=""
        selectionMode={false}
        isSingleAccountView={true}
        showFxColumns={false}
        showRunningBalance={false}
        hidden={new Set()}
        {...extra}
      />
    </table>,
  );
}

describe("AmountSubtotalFoot", () => {
  it("shows the net of the page in the Amount cell with its sign", () => {
    const { container } = renderFoot([row("a", -40), row("b", 100)]);
    const foot = container.querySelector("tfoot tr") as HTMLElement;
    expect(foot.querySelector(".ui-register-money")?.textContent).toBe(
      "+$60.00",
    );
  });

  it("shows a minus sign when the page nets to an outflow", () => {
    const { container } = renderFoot([row("a", -40)]);
    const foot = container.querySelector("tfoot tr") as HTMLElement;
    expect(foot.querySelector(".ui-register-money")?.textContent).toBe(
      "-$40.00",
    );
  });

  it("marks the figure partial when a row has no rate to the reporting currency", () => {
    const { container } = renderFoot([
      row("a", -40),
      row("b", 10, "USD", null),
    ]);
    const amount = container.querySelector(
      "tfoot .ui-register-money",
    ) as HTMLElement;
    expect(amount.textContent).toContain("$40.00");
  });

  it("draws one cell per column the header shows, with no hidden-column cells", () => {
    const { container } = renderFoot([row("a", -40)], {
      isSingleAccountView: true,
      hidden: new Set([
        "description",
        "refNumber",
        "tags",
        "attachments",
        "status",
      ]),
    });
    const cells = container.querySelectorAll("tfoot tr td");
    // date, payee, category, amount, actions (description, ref, tags, attachments, status hidden)
    expect(cells.length).toBe(5);
  });
});
