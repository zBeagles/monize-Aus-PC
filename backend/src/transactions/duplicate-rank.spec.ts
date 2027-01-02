import { rankDuplicates } from "./duplicate-rank";

const row = (id: string, amount: number, date: string, payeeName = "A") => ({
  id,
  amount,
  date,
  payeeName,
});

describe("rankDuplicates", () => {
  it("orders by amount, then date, then payee", () => {
    const kept = row("k", -10, "2026-03-10");
    const ranked = rankDuplicates(kept, [
      row("otherAmount", -11, "2026-03-10"),
      row("farDate", -10, "2026-03-14"),
      row("otherPayee", -10, "2026-03-11", "B"),
      row("best", -10, "2026-03-11", " a "),
    ]);
    expect(ranked.map((r) => r.id)).toEqual([
      "best",
      "otherPayee",
      "farDate",
      "otherAmount",
    ]);
  });
});
