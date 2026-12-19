import {
  cell,
  detectDayOrder,
  parseCurrencyCode,
  parseExportAmount,
  parseExportDate,
  readExportCsv,
  unitsText,
} from "./export-csv";

describe("export CSV reading", () => {
  it("reads headers without regard to case, space or a byte-order mark", () => {
    const table = readExportCsv(
      '\uFEFF" Date ",NAME\r\n"01/02/2026","A, B"\r\n',
    );
    expect(table.headers).toEqual(["date", "name"]);
    expect(cell(table.rows[0], "name")).toBe("A, B");
    expect(cell(table.rows[0], "missing", "date")).toBe("01/02/2026");
  });

  it("reads an empty file as no headers and no rows", () => {
    expect(readExportCsv("")).toEqual({ headers: [], rows: [] });
  });

  it.each([
    ["-29.99", -299_900],
    ["1,234.56", 12_345_600],
    ["AUD 47.85", 478_500],
    ["$5", 50_000],
    ["(3.00)", -30_000],
    ["+0.5", 5_000],
  ])("reads the amount %s", (text, units) => {
    expect(parseExportAmount(text)).toBe(units);
  });

  it.each(["", "-", "abc", "1.2.3", "12,34"])(
    "refuses the amount %j",
    (text) => {
      expect(parseExportAmount(text)).toBeNull();
    },
  );

  it("tells the day order from a part above 12, day first by default", () => {
    expect(detectDayOrder(["01/02/2026", "25/07/2026"])).toBe("dmy");
    expect(detectDayOrder(["07/25/2026"])).toBe("mdy");
    expect(detectDayOrder(["01/02/2026", "x"])).toBe("dmy");
  });

  it("reads ISO and slash dates, refusing a date that does not exist", () => {
    expect(parseExportDate("2026-01-07", "dmy")).toBe("2026-01-07");
    expect(parseExportDate("2026-01-07T10:00:00Z", "dmy")).toBe("2026-01-07");
    expect(parseExportDate("9/6/2026", "dmy")).toBe("2026-06-09");
    expect(parseExportDate("9/6/2026", "mdy")).toBe("2026-09-06");
    expect(parseExportDate("31/02/2026", "dmy")).toBeNull();
    expect(parseExportDate("2026-02-31", "dmy")).toBeNull();
    expect(parseExportDate("soon", "dmy")).toBeNull();
  });

  it("reads a currency code and writes units back as a plain decimal", () => {
    expect(parseCurrencyCode(" aud ")).toBe("AUD");
    expect(parseCurrencyCode("A$")).toBeNull();
    expect(unitsText(305_700)).toBe("30.57");
    expect(unitsText(-12_345)).toBe("-1.2345");
    expect(unitsText(0)).toBe("0.00");
  });
});
