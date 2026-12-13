import { fakeMnyDatabase } from "../__fixtures__/fake-mny-database";
import { readTransactionData } from "./read-transactions";

const COLUMNS = ["htrn", "hacct", "dt", "amt", "cs", "grftt", "act", "frq"];

function readWith(extraColumns: string[], extra: Record<string, number>) {
  const db = fakeMnyDatabase({
    TRN: {
      columns: [...COLUMNS, ...extraColumns],
      rows: [
        {
          htrn: 1,
          hacct: 2,
          dt: new Date(Date.UTC(2024, 0, 5)),
          amt: 10,
          cs: 2,
          grftt: 0,
          act: -1,
          frq: -1,
          ...extra,
        },
      ],
    },
  });
  return readTransactionData(db);
}

describe("readTransactionData: TRN.hstmlRel", () => {
  it("reads a value as the statement release", () => {
    const data = readWith(["hstmlRel"], { hstmlRel: 14 });
    expect(data.transactions[0].statementRelease).toBe(14);
  });

  it("reads -1 as no release", () => {
    const data = readWith(["hstmlRel"], { hstmlRel: -1 });
    expect(data.transactions[0].statementRelease).toBeNull();
  });

  it("leaves the field absent, not empty, when the file lacks the column", () => {
    const data = readWith([], {});
    expect(data.transactions[0].statementRelease).toBeUndefined();
    expect(data.availability[0].missingFields).not.toContain(
      "statementRelease",
    );
  });
});
