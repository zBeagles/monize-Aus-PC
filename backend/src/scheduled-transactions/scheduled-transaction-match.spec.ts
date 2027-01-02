import {
  MatchCandidate,
  mergeOptions,
  pickMatch,
} from "./scheduled-transaction-match";

const subject = {
  date: "2026-09-03",
  amount: -100,
  payeeId: "p1",
  payeeName: "Power Co",
};
const candidate = (over: Partial<MatchCandidate> = {}): MatchCandidate => ({
  scheduledTransactionId: "s1",
  name: "Power",
  originalDate: "2026-09-01",
  dueDate: "2026-09-01",
  amount: -100,
  currencyCode: "AUD",
  payeeId: "p1",
  payeeName: "Power Co",
  ...over,
});
const pick = (...c: MatchCandidate[]) =>
  pickMatch(subject, c, 4)?.scheduledTransactionId ?? null;

describe("pickMatch", () => {
  it("matches the exact amount near the due date", () => {
    expect(pick(candidate())).toBe("s1");
    expect(pick(candidate({ payeeId: null, payeeName: null }))).toBe("s1");
  });

  it("allows a 10% difference only for the same payee", () => {
    expect(pick(candidate({ amount: -109 }))).toBe("s1");
    expect(pick(candidate({ amount: -120 }))).toBeNull();
    expect(
      pick(candidate({ amount: -109, payeeId: null, payeeName: "Other" })),
    ).toBeNull();
  });

  it("refuses the other direction, another payee and a distant date", () => {
    expect(pick(candidate({ amount: 100 }))).toBeNull();
    expect(pick(candidate({ payeeId: "p2" }))).toBeNull();
    expect(pick(candidate({ dueDate: "2026-09-14" }))).toBeNull();
    expect(pick(candidate({ dueDate: "2026-09-13" }))).toBe("s1");
  });

  it("prefers the exact amount, then the nearest date", () => {
    const near = candidate({ scheduledTransactionId: "near", amount: -105 });
    const exact = candidate({
      scheduledTransactionId: "exact",
      dueDate: "2026-09-10",
    });
    expect(pick(near, exact)).toBe("exact");
    expect(pick(exact, candidate({ scheduledTransactionId: "closer" }))).toBe(
      "closer",
    );
  });
});

describe("mergeOptions", () => {
  it("offers any amount or date in the same direction, nearest first", () => {
    const far = candidate({
      scheduledTransactionId: "far",
      amount: -999,
      payeeId: "p2",
      dueDate: "2027-06-01",
    });
    const near = candidate({ scheduledTransactionId: "near", amount: -1 });
    const deposit = candidate({ scheduledTransactionId: "in", amount: 100 });
    expect(
      mergeOptions(subject, [far, deposit, near]).map(
        (c) => c.scheduledTransactionId,
      ),
    ).toEqual(["near", "far"]);
  });
});
