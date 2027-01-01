import {
  aggregationConfig,
  resolveReportConfig,
  splitsIncomeExpense,
} from "./report-config";
import {
  DirectionFilter,
  GroupByType,
  MetricType,
  ReportCategoryType,
  TransferMeasure,
} from "./entities/custom-report.entity";

describe("resolveReportConfig and the transfer measure", () => {
  it("drops a cleared measure, so the report stores as before", () => {
    const config = resolveReportConfig(GroupByType.CATEGORY, {
      metric: MetricType.TOTAL_AMOUNT,
      transferMeasure: null,
    });
    expect("transferMeasure" in config).toBe(false);
  });

  it("keeps a measure it is given", () => {
    expect(
      resolveReportConfig(GroupByType.CATEGORY, {
        transferMeasure: TransferMeasure.NET,
      }).transferMeasure,
    ).toBe(TransferMeasure.NET);
  });
});

// docs/specs/transfer-categories.md section 8.2.
describe("splitsIncomeExpense", () => {
  const config = resolveReportConfig(GroupByType.MONTH, {
    direction: DirectionFilter.BOTH,
    splitIncomeExpense: true,
  });

  it("applies to a total in both directions over groups", () => {
    expect(splitsIncomeExpense(GroupByType.MONTH, config)).toBe(true);
  });

  it.each([
    [GroupByType.NONE, {}],
    [GroupByType.MONTH, { metric: MetricType.COUNT }],
    [GroupByType.MONTH, { direction: DirectionFilter.OUTGOING }],
    [GroupByType.MONTH, { transferMeasure: TransferMeasure.NET }],
    [GroupByType.MONTH, { splitIncomeExpense: false }],
    [GroupByType.MONTH, { includeTransfers: true }],
  ])("does not apply to %s %o", (groupBy, changes) => {
    expect(splitsIncomeExpense(groupBy, { ...config, ...changes })).toBe(false);
  });
});

describe("aggregationConfig", () => {
  const base = resolveReportConfig(GroupByType.CATEGORY, {
    metric: MetricType.TOTAL_AMOUNT,
    direction: DirectionFilter.EXPENSES_ONLY,
  });

  it("returns a report without a measure unchanged", () => {
    expect(aggregationConfig(GroupByType.CATEGORY, base)).toBe(base);
  });

  it.each([
    [TransferMeasure.OUTGOING, DirectionFilter.EXPENSES_ONLY],
    [TransferMeasure.INCOMING, DirectionFilter.INCOME_ONLY],
    [TransferMeasure.NET, DirectionFilter.BOTH],
  ])("settles %s cells as %s, transfers in, any category", (measure, dir) => {
    const config = aggregationConfig(GroupByType.CATEGORY, {
      ...base,
      transferMeasure: measure,
    });
    expect(config).toMatchObject({
      direction: dir,
      includeTransfers: true,
      categoryType: ReportCategoryType.ALL,
      transferMeasure: measure,
    });
  });

  it.each([
    [TransferMeasure.OUTGOING, DirectionFilter.OUTGOING],
    [TransferMeasure.INCOMING, DirectionFilter.INCOMING],
    [TransferMeasure.NET, DirectionFilter.BOTH],
  ])("lists %s legs with their own sign", (measure, dir) => {
    const config = aggregationConfig(GroupByType.NONE, {
      ...base,
      metric: MetricType.NONE,
      transferMeasure: measure,
    });
    expect(config.direction).toBe(dir);
  });
});
