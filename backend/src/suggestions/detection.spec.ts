import { detectBills } from "./bill-detection.util";
import { detectRules } from "./rule-detection.util";
import { commonStartText } from "./series.util";
import type { HistoryRow } from "./suggestions.types";

let id = 0;
const row = (
  date: string,
  overrides: Partial<HistoryRow> = {},
): HistoryRow => ({
  id: `t${id++}`,
  accountId: "acc",
  accountName: "Everyday",
  payeeId: null,
  payeeName: "NETFLIX 1234",
  payeeDefaultCategoryId: null,
  categoryId: "cat",
  currencyCode: "AUD",
  date,
  amount: -15.99,
  isTransfer: false,
  linkedAccountId: null,
  linkedAccountName: null,
  ...overrides,
});
const names = new Map([["cat", "Entertainment"]]);
const monthly = (overrides: Partial<HistoryRow> = {}) =>
  ["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"].map((d) =>
    row(d, overrides),
  );

describe("detectBills", () => {
  it("proposes a monthly bill with its next date and latest amount", () => {
    const rows = [...monthly(), row("2027-01-05", { amount: -17.99 })];
    const [bill] = detectBills(rows, [], names, "2027-01-10");
    expect(bill).toMatchObject({
      frequency: "MONTHLY",
      amount: -17.99,
      amountVaries: true,
      nextDueDate: "2027-02-05",
      categoryName: "Entertainment",
      occurrences: 5,
    });
  });

  it("keeps the month-end day after a short month", () => {
    const rows = ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"].map(
      (d) => row(d),
    );
    expect(detectBills(rows, [], names, "2026-05-10")[0].nextDueDate).toBe(
      "2026-05-31",
    );
  });

  it("skips a twice-monthly pattern the app cannot schedule", () => {
    const rows = ["2026-01-01", "2026-01-15", "2026-02-01", "2026-02-15"].map(
      (d) => row(d),
    );
    expect(detectBills(rows, [], names, "2026-02-20")).toEqual([]);
  });

  it("proposes a deposit, keeping its sign", () => {
    const [deposit] = detectBills(
      monthly({ amount: 2500, payeeName: "Salary" }),
      [],
      names,
      "2026-12-10",
    );
    expect(deposit.amount).toBe(2500);
  });

  it("leaves out stopped series, transfers and scheduled ones", () => {
    expect(detectBills(monthly(), [], names, "2027-03-01")).toEqual([]);
    expect(
      detectBills(monthly({ isTransfer: true }), [], names, "2026-12-10"),
    ).toEqual([]);
    const schedule = {
      accountId: "acc",
      payeeId: null,
      payeeName: "Netflix",
      name: "Netflix",
      amount: -15.99,
    };
    expect(detectBills(monthly(), [schedule], names, "2026-12-10")).toEqual([]);
  });
});

describe("detectRules", () => {
  it("proposes a category rule from consistent payee text", () => {
    const [rule] = detectRules(monthly(), [], names);
    expect(rule).toMatchObject({
      type: "category",
      matchText: "NETFLIX 1234",
      categoryId: "cat",
    });
  });

  it("proposes a default category where the payee has a record and none", () => {
    const [rule] = detectRules(monthly({ payeeId: "p1" }), [], names);
    expect(rule.type).toBe("payee-category");
    expect(
      detectRules(
        monthly({ payeeId: "p1", payeeDefaultCategoryId: "cat" }),
        [],
        names,
      ),
    ).toEqual([]);
  });

  it("proposes a transfer rule when the same text keeps moving to one account", () => {
    const rows = monthly({
      isTransfer: true,
      categoryId: null,
      payeeName: "SAVINGS PLAN",
      linkedAccountId: "sav",
      linkedAccountName: "Savings",
      amount: -200,
    });
    const [rule] = detectRules(rows, [], names);
    expect(rule).toMatchObject({
      type: "transfer",
      linkedAccountId: "sav",
      amountSign: -1,
    });
  });

  it("ignores the app's own transfer labels and covered rows", () => {
    const transfer = monthly({
      isTransfer: true,
      payeeName: "Transfer to Savings",
      linkedAccountId: "sav",
      linkedAccountName: "Savings",
    });
    expect(detectRules(transfer, [], names)).toEqual([]);
    const covering = {
      condition: {
        field: "payeeText" as const,
        op: "startsWith" as const,
        value: "netflix",
      },
      activeFrom: null,
      activeTo: null,
      actionTypes: ["set_category"],
    };
    expect(detectRules(monthly(), [covering], names)).toEqual([]);
  });
});

describe("commonStartText", () => {
  it("cuts at a word and refuses a start too short to identify anything", () => {
    expect(commonStartText(["SQ *CAFE 01", "SQ *CAFE 02"])).toBe("SQ *CAFE");
    expect(commonStartText(["ABC", "ABD"])).toBeNull();
  });
});
