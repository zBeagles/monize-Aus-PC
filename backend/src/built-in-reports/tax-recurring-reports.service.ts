import {
  assetValueChangeExclusionSql,
  superFundAccountExclusionSql,
} from "../common/asset-value-change-filter.util";
import { addMonthsClamped } from "../common/recurrence";
import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { Category } from "../categories/entities/category.entity";
import {
  financialYearOf,
  financialYearRange,
} from "../common/financial-year.util";
import {
  ConversionGaps,
  RATE_BASIS_GROUP_BY,
  RawRateBasis,
  ReportCurrencyService,
  wholeGroups,
  rateBasisColumnsSql,
} from "./report-currency.service";
import { FxAggregate } from "../common/fx-aggregate";
import {
  ASSESSABLE_INCOME_FIELDS,
  STATEMENT_AMOUNT_COLUMNS,
  STATEMENT_AMOUNT_FIELDS,
  StatementAmountField,
} from "../investment-tax-statements/statement-fields";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import { assertHouseholdMemberOwned } from "../household-members/household-member-owned";
import {
  TaxMemberScope,
  applyTaxMemberShare,
  taxMemberShare,
  taxRowMember,
} from "./tax-member-share";
import {
  TaxStatementTotals,
  TaxIncomeTransaction,
  TaxStatementRow,
  TaxSummaryResponse,
  RecurringExpensesResponse,
  RecurringExpenseItem,
  BillPaymentHistoryResponse,
  BillPaymentItem,
  MonthlyBillTotal,
} from "./dto";
import {
  DEFAULT_RECURRING_EXPENSE_RANGE,
  type RecurringExpenseFrequency,
  type RecurringExpenseRange,
} from "./dto/recurring-expenses.dto";
import { includesSpendingCategory } from "./spending-reports.service";
import {
  CategoryType,
  categoryTypeOfOrUndefined,
} from "../categories/category-type.util";
import {
  formatDateYMD,
  formatDateYMDLocal,
  localDateForColumn,
  todayYMD,
} from "../common/date-utils";
import {
  MONEY_SCALE,
  sumMoney,
  toMoneyNumber,
  roundMoney,
} from "../common/round.util";
import { reportFigure } from "../common/report-figure";
import {
  investmentCategoryPostingsSql,
  postingFilterSql,
} from "../common/investment-category-postings";
import {
  investmentExclusionSql,
  investmentLinkedSplitExclusion,
  reportableTransactionAmountSql,
} from "../common/investment-filter.util";

/**
 * Investment scope is LINKAGE, never account type (INV-REPORT-001, issue #1257):
 * the cash sleeve of an INVESTMENT account holds ordinary money, while the cash
 * leg a trade generated is not spending or income. Both halves of the predicate,
 * and why the account type cannot express either, live in
 * `common/investment-filter.util.ts`.
 */
const INVESTMENT_EXCLUSION = investmentExclusionSql({
  accountAlias: "a",
  transactionAlias: "t",
  splitAlias: "ts",
});
const INVESTMENT_EXCLUSION_NO_SPLITS = investmentExclusionSql({
  accountAlias: "a",
  transactionAlias: "t",
});

/**
 * Recurrence and bill matching read one row per payment and never join splits,
 * so the embedded investment or transfer part of a split parent comes out of the
 * amount rather than out of the row -- and the amount is derived once, not per
 * joined split line, so one payment stays one occurrence (branch audit
 * F-RPT-001).
 */
const REPORTABLE_TX_AMOUNT = reportableTransactionAmountSql(
  "t",
  "payment_split",
  { excludeAssetValueChanges: true },
);

/**
 * A split parent's ordinary lines as JSON (`[{ categoryId, amount }]`), so an
 * estimated bill can be matched on the line in its category, as its estimate
 * reads it (issue #2096). NULL for a plain row.
 */
const SPLIT_CATEGORY_LINES = `CASE WHEN t.is_split = true THEN (
          SELECT json_agg(json_build_object('categoryId', bl.category_id, 'amount', bl.amount))
            FROM transaction_splits bl
           WHERE bl.transaction_id = t.id
             AND bl.transfer_account_id IS NULL
             AND ${investmentLinkedSplitExclusion("bl")}
             AND ${assetValueChangeExclusionSql("t", "bl")}
        ) END`;

/**
 * The same two halves of the predicate for the history subquery's own aliases
 * (`h`, `ha`), so the history start the recurring estimate is measured against
 * counts exactly the rows the analysis counts.
 */
const HISTORY_INVESTMENT_EXCLUSION_NO_SPLITS = investmentExclusionSql({
  accountAlias: "ha",
  transactionAlias: "h",
});
const HISTORY_REPORTABLE_TX_AMOUNT = reportableTransactionAmountSql(
  "h",
  "history_split",
  { excludeAssetValueChanges: true },
);

/** Months each bounded recurring-expense window looks back. */
const RECURRING_RANGE_MONTHS: Record<
  Exclude<RecurringExpenseRange, "all">,
  number
> = {
  "6m": 6,
  "1y": 12,
  "2y": 24,
  "5y": 60,
};

/**
 * Payments per six months for each frequency label. The thresholds were set
 * for the original six-month window; a wider window scales them by its length,
 * so a monthly bill reads MONTHLY over five years too rather than WEEKLY.
 */
const FREQUENCY_PER_SIX_MONTHS: ReadonlyArray<
  [number, RecurringExpenseFrequency]
> = [
  [24, "WEEKLY"],
  [12, "BIWEEKLY"],
  [5, "MONTHLY"],
  [3, "OCCASIONAL"],
];

function classifyFrequency(
  occurrences: number,
  monthCount: number,
): RecurringExpenseFrequency {
  for (const [perSixMonths, frequency] of FREQUENCY_PER_SIX_MONTHS) {
    // occurrences / monthCount >= perSixMonths / 6, in integers.
    if (occurrences * 6 >= perSixMonths * monthCount) return frequency;
  }
  return "IRREGULAR";
}

const DAYS_PER_MONTH = 365.25 / 12;

/** Months from one YYYY-MM-DD date to another, to the nearest month, at least 1. */
function monthsBetween(startYmd: string, endYmd: string): number {
  const toUtc = (ymd: string) => {
    const [y, m, d] = ymd.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const days = (toUtc(endYmd) - toUtc(startYmd)) / 86_400_000;
  return Math.max(1, Math.round(days / DAYS_PER_MONTH));
}

/** A statement's figures as one JSON object, keyed by field. */
const STATEMENT_JSON_SQL = `json_build_object(${STATEMENT_AMOUNT_FIELDS.map(
  (field) => `'${field}', s.${STATEMENT_AMOUNT_COLUMNS[field]}`,
).join(", ")}, 'companyDividend', s.company_dividend)`;

/** A statement row's figures, and which item of the return they go to. */
type StatementJson = Partial<Record<StatementAmountField, string | number>> & {
  companyDividend?: boolean;
};

/**
 * The year's tax statements summed per figure, each the selected person's
 * share and converted into the reporting currency
 * (docs/specs/investment-tax-statements.md section 3). A statement that cannot
 * be converted is left out whole and withholds the statement totals and the
 * income total (TS-6).
 */
function sumTaxStatements(
  rows: ReadonlyArray<
    RawRateBasis & {
      share: number;
      statement?: StatementJson | null;
      row_id?: string | null;
      payee_name?: string | null;
      description?: string | null;
    }
  >,
  convert: (amount: number, row: RawRateBasis) => number | null,
  places: number,
): {
  response: TaxStatementTotals;
  knownAssessableIncome: number;
  complete: boolean;
  missingCurrencies: string[];
  excludedCount: number;
} {
  const sums = new Map<StatementAmountField, FxAggregate>(
    STATEMENT_AMOUNT_FIELDS.map((field) => [field, new FxAggregate()]),
  );
  const itemSums = [false, true].map(
    () =>
      new Map<StatementAmountField, FxAggregate>(
        STATEMENT_AMOUNT_FIELDS.map((field) => [field, new FxAggregate()]),
      ),
  );
  let companyCount = 0;
  const gaps = new ConversionGaps();
  const capitalGains: TaxStatementTotals["capitalGains"] = [];
  let count = 0;
  const listedStatements: TaxStatementRow[] = [];
  for (const row of rows) {
    const converted = STATEMENT_AMOUNT_FIELDS.map((field) => {
      const stored = toMoneyNumber(
        String(row.statement?.[field] ?? 0),
        MONEY_SCALE,
      );
      return convert(applyTaxMemberShare(stored, row.share), row);
    });
    if (converted.some((amount) => amount === null)) {
      gaps.record(row.currency_code);
      continue;
    }
    count += 1;
    const company = row.statement?.companyDividend === true;
    if (company) companyCount += 1;
    STATEMENT_AMOUNT_FIELDS.forEach((field, i) => {
      sums.get(field)!.addConverted(converted[i] as number);
      itemSums[Number(company)]
        .get(field)!
        .addConverted(converted[i] as number);
    });
    const figure = (field: StatementAmountField) =>
      roundMoney(
        converted[STATEMENT_AMOUNT_FIELDS.indexOf(field)] as number,
        places,
      );
    listedStatements.push({
      id: row.row_id ?? "",
      security: row.payee_name ?? "",
      account: row.description ?? "",
      companyDividend: company,
      amounts: Object.fromEntries(
        STATEMENT_AMOUNT_FIELDS.map((field) => [field, figure(field)]),
      ),
    });
    const total = figure("totalCapitalGains");
    const net = figure("netCapitalGain");
    if (total !== 0 || net !== 0) capitalGains.push({ total, net });
  }
  const subtotals = (by: Map<StatementAmountField, FxAggregate>) =>
    Object.fromEntries(
      STATEMENT_AMOUNT_FIELDS.map((field) => [
        field,
        by.get(field)!.knownSubtotalAt(places),
      ]),
    ) as Record<StatementAmountField, number>;
  const figures = subtotals(sums);
  const knownAssessableIncome = sumMoney(
    ASSESSABLE_INCOME_FIELDS.map((field) => figures[field]),
    places,
  );
  return {
    response: {
      count,
      rows: listedStatements.sort((a, b) =>
        a.security.localeCompare(b.security),
      ),
      figures,
      trustFigures: subtotals(itemSums[0]),
      companyFigures: subtotals(itemSums[1]),
      companyCount,
      capitalGains,
      assessableIncome: gaps.headline(knownAssessableIncome),
      knownAssessableIncome,
      complete: gaps.isComplete,
    },
    knownAssessableIncome,
    complete: gaps.isComplete,
    missingCurrencies: gaps.missingCurrencies,
    excludedCount: gaps.excludedCount,
  };
}

@Injectable()
export class TaxRecurringReportsService {
  constructor(
    private dataSource: DataSource,
    private currencyService: ReportCurrencyService,
  ) {}

  /**
   * Income, expenses and deductions for one financial year. The year opens on
   * the user's `financialYearStartMonth` and is named by the calendar year it
   * ends in (FY2026 with a July start is 2025-07-01 to 2026-06-30); omitted,
   * it is the financial year today falls in. A category counts as deductible
   * when it or an ancestor carries `taxDeductible`, and is left out of the
   * summary altogether when it or an ancestor carries `taxExcluded`.
   */
  async getTaxSummary(
    userId: string,
    year?: number,
    householdMemberId?: string,
    options: {
      /**
       * Categories (and their children) holding tax already withheld from pay
       * (docs/specs/tax-estimate.md section 3). Their rows are summed into
       * `taxWithheld` and are in no list or total, excluded or not.
       */
      withheldCategoryIds?: string[];
      /** Leave out ledger rows dated after this day (`YYYY-MM-DD`). */
      through?: string;
    } = {},
  ): Promise<TaxSummaryResponse> {
    const defaultCurrency =
      await this.currencyService.getDefaultCurrency(userId);
    // Every figure leaves rounded once at the reporting currency's places
    // (docs/specs/report-rounding-and-aggregation.md section 6).
    const places = await this.currencyService.getReportPlaces(defaultCurrency);

    const startMonth =
      await this.currencyService.getFinancialYearStartMonth(userId);
    const financialYear = year ?? financialYearOf(todayYMD(), startMonth);
    const { startDate, endDate } = financialYearRange(
      financialYear,
      startMonth,
    );

    // The last day ledger rows are read to; statements stay on the year's end.
    const through =
      options.through && options.through < endDate ? options.through : null;
    const lastRow = through ? "$6" : "$3";

    const query = `
      SELECT
        t.id AS transaction_id,
        COALESCE(ts.category_id, t.category_id) as category_id,
        t.currency_code,
        ${rateBasisColumnsSql("$4")},
        COALESCE(ts.amount, t.amount) as amount,
        a.household_member_id,
        -- An investment or super account's rows are its owner's; any other
        -- account's follow the category's person (tax-member-share.ts).
        (a.account_type = 'INVESTMENT') AS follows_account,
        NULL::json AS statement,
        COALESCE(ts.id, t.id) AS row_id,
        t.transaction_date::text AS transaction_date,
        t.payee_name AS payee_name,
        COALESCE(ts.memo, t.description) AS description,
        t.id AS link_transaction_id
      FROM transactions t
      LEFT JOIN transaction_splits ts ON ts.transaction_id = t.id
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.user_id = $1
        AND t.transaction_date >= $2
        AND t.transaction_date <= ${lastRow}
        AND t.is_transfer = false
        AND (t.status IS NULL OR t.status != 'VOID')
        AND t.parent_transaction_id IS NULL
        AND ${INVESTMENT_EXCLUSION}
        AND ${assetValueChangeExclusionSql("t", "ts")}
        AND (ts.transfer_account_id IS NULL OR ts.id IS NULL)
      UNION ALL
      -- The categorized charges and distributions of investment transactions,
      -- whose cash rows are excluded above by linkage
      -- (docs/specs/investment-charges.md section 9.3, INV-CHARGE-005).
      SELECT
        NULL::uuid AS transaction_id,
        p.category_id,
        p.currency_code,
        ${rateBasisColumnsSql("$4", "p")},
        p.amount,
        -- Income a holding earned is its owner's, wherever the cash landed.
        pa.household_member_id,
        true AS follows_account,
        NULL::json AS statement,
        p.id AS row_id,
        p.transaction_date::text AS transaction_date,
        ps.name::text AS payee_name,
        p.memo AS description,
        -- The posting's cash row in the register, where it moved any.
        COALESCE(pit.transaction_id, pis.transaction_id) AS link_transaction_id
      FROM ${investmentCategoryPostingsSql()} p
      LEFT JOIN accounts pa ON pa.id = p.investment_account_id
      LEFT JOIN securities ps ON ps.id = p.security_id
      LEFT JOIN investment_transactions pit ON pit.id = p.investment_transaction_id
      LEFT JOIN transaction_splits pis ON pis.id = pit.transaction_split_id
      WHERE ${postingFilterSql("p", { user: "$1", from: "$2", to: lastRow, excludeSuperFunds: true })}
        -- A holding with a tax statement for the year reports the statement,
        -- not its recorded distributions (docs/specs/investment-tax-statements.md
        -- TS-1); its charges still count.
        AND NOT (
          p.posting_kind = 'INCOME'
          AND EXISTS (
            SELECT 1 FROM investment_tax_statements its
             WHERE its.user_id = p.user_id
               AND its.account_id = p.investment_account_id
               AND its.security_id = p.security_id
               AND its.financial_year = $5
          )
        )
      UNION ALL
      -- The year's tax statements, each its account owner's (TS-4), in the
      -- account's currency, converted on the year's last day (TS-6).
      SELECT
        NULL::uuid AS transaction_id,
        NULL::uuid AS category_id,
        sa.currency_code,
        CASE WHEN sa.currency_code = $4::text THEN NULL ELSE $3::text END AS tx_date,
        NULL::numeric AS own_rate,
        0::numeric AS amount,
        sa.household_member_id,
        true AS follows_account,
        ${STATEMENT_JSON_SQL} AS statement,
        s.id AS row_id,
        NULL::text AS transaction_date,
        sec.name::text AS payee_name,
        sa.name::text AS description,
        NULL::uuid AS link_transaction_id
      FROM investment_tax_statements s
      JOIN accounts sa ON sa.id = s.account_id
      LEFT JOIN securities sec ON sec.id = s.security_id
      WHERE s.user_id = $1
        AND s.financial_year = $5
        AND ${superFundAccountExclusionSql("s.user_id", "s.account_id")}
    `;

    interface RawTaxRow extends RawRateBasis {
      transaction_id?: string | null;
      category_id: string | null;
      amount: string;
      household_member_id: string | null;
      follows_account?: boolean | null;
      /** A tax statement's figures; absent or null on every other row. */
      statement?: StatementJson | null;
      row_id?: string | null;
      transaction_date?: string | null;
      payee_name?: string | null;
      description?: string | null;
      link_transaction_id?: string | null;
    }

    // One person's view (docs/specs/household-members.md section 3): the
    // member is checked as the caller's own and the household counted in the
    // same transaction as the read.
    const { rows: allRows, scope } = await withScopedDb(
      this.dataSource,
      async (m) => {
        let memberScope: TaxMemberScope | null = null;
        if (householdMemberId) {
          await assertHouseholdMemberOwned(m, userId, householdMemberId);
          const memberCount = await m
            .getRepository(HouseholdMember)
            .count({ where: { userId } });
          memberScope = { memberId: householdMemberId, memberCount };
        }
        const rows: RawTaxRow[] = await m.query(query, [
          userId,
          startDate,
          endDate,
          defaultCurrency,
          financialYear,
          ...(through ? [through] : []),
        ]);
        return { rows, scope: memberScope };
      },
    );
    const categories = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(Category).find({
        where: { userId },
      }),
    );
    const categoryMap = new Map(categories.map((c) => [c.id, c]));

    // The person a category names, its own or its nearest ancestor's.
    const categoryMember = (categoryId: string | null): string | null => {
      const seen = new Set<string>();
      let current = categoryId ? categoryMap.get(categoryId) : undefined;
      while (current && !seen.has(current.id)) {
        if (current.householdMemberId) return current.householdMemberId;
        seen.add(current.id);
        current = current.parentId
          ? categoryMap.get(current.parentId)
          : undefined;
      }
      return null;
    };

    const withheldIds = new Set(options.withheldCategoryIds ?? []);
    const isWithheld = (categoryId: string | null): boolean => {
      const seen = new Set<string>();
      let current = categoryId ? categoryMap.get(categoryId) : undefined;
      while (current && !seen.has(current.id)) {
        if (withheldIds.has(current.id)) return true;
        seen.add(current.id);
        current = current.parentId
          ? categoryMap.get(current.parentId)
          : undefined;
      }
      return false;
    };
    // Tax withheld from a pay split belongs to whoever the pay is: when its own
    // category names no one, the one person its income lines name.
    const payMembers = new Map<string, Set<string>>();
    if (withheldIds.size > 0) {
      for (const row of allRows) {
        const member = categoryMember(row.category_id);
        if (!row.transaction_id || !member || Number(row.amount) <= 0) continue;
        const members = payMembers.get(row.transaction_id) ?? new Set();
        payMembers.set(row.transaction_id, members.add(member));
      }
    }
    const rowCategoryMember = (row: RawTaxRow): string | null => {
      const own = categoryMember(row.category_id);
      if (own || !isWithheld(row.category_id)) return own;
      const members = payMembers.get(row.transaction_id ?? "");
      return members?.size === 1 ? [...members][0] : null;
    };

    // Each row carries the selected person's part of it. A row owned by
    // someone else is dropped before conversion, so a missing rate on it
    // withholds nothing from this person's figures.
    const ownRows = allRows
      .map((row) => {
        const share = taxMemberShare(
          taxRowMember({
            followsAccount: row.follows_account === true,
            accountMemberId: row.household_member_id,
            categoryMemberId: rowCategoryMember(row),
          }),
          scope,
        );
        return {
          ...row,
          amount: String(
            applyTaxMemberShare(toMoneyNumber(row.amount, MONEY_SCALE), share),
          ),
          share,
        };
      })
      .filter((row) => row.share > 0);
    const rawResults = ownRows.filter((row) => !row.statement);
    const statementRows = ownRows.filter((row) => !!row.statement);
    // A category nets its rows of both signs, so a category with a row no
    // rate reaches on its date is left out whole: a debit kept beside a
    // dropped refund would overstate it, or count it deductible.
    const convert = wholeGroups(
      rawResults,
      await this.currencyService.buildConverter(ownRows, defaultCurrency),
      (row) => `${row.category_id ?? ""}|${row.currency_code}`,
      (row) => [toMoneyNumber(row.amount, MONEY_SCALE)],
    );

    // Deductible and excluded are the user's call, per category: its own
    // flag or any ancestor's. Never guessed from the category's name.
    const inheritsFlag = (
      category: Category | null | undefined,
      flag: "taxDeductible" | "taxExcluded",
    ): boolean => {
      const seen = new Set<string>();
      let current = category ?? undefined;
      while (current && !seen.has(current.id)) {
        if (current[flag]) return true;
        seen.add(current.id);
        current = current.parentId
          ? categoryMap.get(current.parentId)
          : undefined;
      }
      return false;
    };

    const withheld = new FxAggregate();

    const incomeBySource = new Map<string, FxAggregate>();
    const deductibleExpenses = new Map<string, FxAggregate>();
    // Expenses the summary counts (not Tax excluded) that are not deductible.
    const nonDeductibleExpenses = new Map<string, FxAggregate>();
    const allExpensesByCategory = new Map<string, FxAggregate>();
    const totalIncome = new FxAggregate();
    const totalExpenses = new FxAggregate();
    // A row with no rate into the reporting currency is unknown, never its
    // unconverted figure (INV-FX-001): it is in no category list and no total,
    // and its currency is named. A tax figure is withheld rather than shown
    // short.
    const gaps = new ConversionGaps();
    // Netted per actual category (NULL kept apart by sign: it has no
    // direction), so an income child and an expense child under one parent do
    // not cancel; the display name only groups the classified results.
    const netByCategory = new Map<
      string,
      {
        name: string;
        deductible: boolean;
        categoryType?: CategoryType;
        net: FxAggregate;
      }
    >();

    // The rows behind each category's net, kept so those in the income and
    // deductible categories can be listed. Keyed as netByCategory is.
    const countedRows: Array<{
      key: string;
      row: RawTaxRow;
      amount: number;
    }> = [];
    const taxableKinds = new Map<string, TaxIncomeTransaction["kind"]>();
    // The rows behind the tax already paid: withholding rows and the
    // statements' withheld amounts and credits.
    const paidRows: TaxIncomeTransaction[] = [];
    const listed = (
      row: RawTaxRow,
      kind: TaxIncomeTransaction["kind"],
      amount: number,
    ): TaxIncomeTransaction => ({
      id: row.row_id ?? "",
      transactionId: row.link_transaction_id ?? null,
      kind,
      date: row.transaction_date ?? "",
      payee: row.payee_name ?? null,
      description: row.description ?? null,
      categoryName:
        (row.category_id && categoryMap.get(row.category_id)?.name) ||
        "Uncategorized",
      amount: roundMoney(amount, places),
    });

    rawResults.forEach((row) => {
      // A tax-excluded category is in no list and no total: not taxable
      // income, not an expense, not a deduction. Checked before conversion, so
      // a missing rate on a row the report leaves out withholds nothing.
      const paidTax = isWithheld(row.category_id);
      if (
        !paidTax &&
        row.category_id &&
        inheritsFlag(categoryMap.get(row.category_id), "taxExcluded")
      )
        return;
      const amount = convert(
        // An aggregate in the row's own currency, read before conversion: a coin's
        // sum keeps its stored 8 places (MONEY_SCALE, lossless; a fiat figure reads
        // the same), so a 2,500-sat total is not rounded to zero before it is
        // converted (INV-MONEY-001).
        toMoneyNumber(row.amount, MONEY_SCALE),
        row,
      );
      if (amount === null) {
        gaps.record(
          row.currency_code,
          `${row.category_id ?? ""}|${row.currency_code}`,
        );
        return;
      }
      if (paidTax) {
        // Withholding leaves the account, so it is stored negative.
        withheld.addConverted(-amount);
        paidRows.push(listed(row, "withheld", -amount));
        return;
      }
      const category = row.category_id
        ? categoryMap.get(row.category_id)
        : null;
      const parentCategory = category?.parentId
        ? categoryMap.get(category.parentId)
        : null;
      const catName = parentCategory?.name || category?.name || "Uncategorized";

      // Signed, so a refund lowers its category rather than reading as income
      // (INV-REPORT-004).
      const key =
        row.category_id ?? (amount < 0 ? "null:spend" : "null:income");
      const entry = netByCategory.get(key) ?? {
        name: catName,
        deductible: inheritsFlag(category, "taxDeductible"),
        categoryType: categoryTypeOfOrUndefined(category),
        net: new FxAggregate(),
      };
      entry.net.addConverted(amount);
      netByCategory.set(key, entry);
      countedRows.push({ key, row, amount });
    });

    // Classify the leaf before grouping by its display parent. Only a missing
    // classification falls back to the movement's sign.
    const addTo = (
      map: Map<string, FxAggregate>,
      name: string,
      net: FxAggregate,
      spent: boolean,
    ) => {
      const sum = map.get(name) ?? new FxAggregate();
      if (spent) sum.mergeNegated(net);
      else sum.merge(net);
      map.set(name, sum);
    };
    netByCategory.forEach(
      ({ name: catName, deductible, categoryType, net }, key) => {
        if (
          categoryType === undefined ? net.sign > 0 : categoryType === "income"
        ) {
          taxableKinds.set(key, "income");
          totalIncome.merge(net);
          addTo(incomeBySource, catName, net, false);
        } else if (includesSpendingCategory(-net.sign, categoryType)) {
          totalExpenses.mergeNegated(net);
          addTo(allExpensesByCategory, catName, net, true);
          if (deductible) taxableKinds.set(key, "deduction");
          if (deductible) addTo(deductibleExpenses, catName, net, true);
          else addTo(nonDeductibleExpenses, catName, net, true);
        }
      },
    );

    // Every row behind the categorized income and deductions, oldest first. An
    // amount's sign is its effect on taxable income: a deduction's spending is
    // already negative.
    const incomeTransactions: TaxIncomeTransaction[] = countedRows
      .flatMap(({ key, row, amount }) => {
        const kind = taxableKinds.get(key);
        if (!kind) return [];
        return [listed(row, kind, amount)];
      })
      .sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));

    const statements = sumTaxStatements(statementRows, convert, places);
    for (const row of statementRows) {
      for (const [field, kind] of [
        ["tfnAmountsWithheld", "tfn"],
        ["frankingCredits", "franking"],
      ] as const) {
        const stored = toMoneyNumber(
          String(row.statement?.[field] ?? 0),
          MONEY_SCALE,
        );
        const amount = convert(applyTaxMemberShare(stored, row.share), row);
        if (!amount) continue;
        paidRows.push({
          ...listed(row, kind, amount),
          id: `${row.row_id}:${kind}`,
          date: endDate,
          categoryName: "Investment tax statement",
        });
      }
    }
    paidRows.sort(
      (x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id),
    );
    // A statement's assessable figures are income (TS-2), franking credits
    // included: they are the gross-up as well as an offset.
    totalIncome.addConverted(statements.knownAssessableIncome);

    const deductible = new FxAggregate();
    for (const sum of deductibleExpenses.values()) deductible.merge(sum);
    const nonDeductible = new FxAggregate();
    for (const sum of nonDeductibleExpenses.values()) nonDeductible.merge(sum);
    const knownIncome = totalIncome.knownSubtotalAt(places);
    const knownExpenses = totalExpenses.knownSubtotalAt(places);
    const knownDeductible = deductible.knownSubtotalAt(places);
    const knownNonDeductible = nonDeductible.knownSubtotalAt(places);
    const listOf = (map: Map<string, FxAggregate>) =>
      Array.from(map.entries())
        .map(([name, sum]) => ({ name, total: sum.knownSubtotalAt(places) }))
        .sort((a, b) => b.total - a.total);

    return {
      incomeBySource: listOf(incomeBySource),
      deductibleExpenses: listOf(deductibleExpenses),
      nonDeductibleExpenses: listOf(nonDeductibleExpenses),
      allExpenses: listOf(allExpensesByCategory),
      totals: {
        income: statements.complete ? gaps.headline(knownIncome) : null,
        expenses: gaps.headline(knownExpenses),
        deductible: gaps.headline(knownDeductible),
        nonDeductible: gaps.headline(knownNonDeductible),
        knownIncome,
        knownExpenses,
        knownDeductible,
        knownNonDeductible,
      },
      taxStatements: statements.response,
      incomeTransactions,
      taxPaidTransactions: paidRows,
      ...(withheldIds.size > 0
        ? { taxWithheld: withheld.knownSubtotalAt(places) }
        : {}),
      currency: defaultCurrency,
      missingCurrencies: Array.from(
        new Set([...gaps.missingCurrencies, ...statements.missingCurrencies]),
      ).sort(),
      excludedCount: gaps.excludedCount + statements.excludedCount,
      financialYear,
      financialYearStartMonth: startMonth,
      startDate,
      endDate,
      householdMemberId: scope?.memberId ?? null,
      jointSplitBetween: scope ? Math.max(1, scope.memberCount) : null,
    };
  }

  async getRecurringExpenses(
    userId: string,
    minOccurrences: number = 3,
    range: RecurringExpenseRange = DEFAULT_RECURRING_EXPENSE_RANGE,
  ): Promise<RecurringExpensesResponse> {
    const defaultCurrency =
      await this.currencyService.getDefaultCurrency(userId);
    const places = await this.currencyService.getReportPlaces(defaultCurrency);

    const now = localDateForColumn(todayYMD());
    const endDate = formatDateYMDLocal(now);
    // `all` has no lower bound: $2 is NULL and the predicate always holds.
    let startDate: string | null = null;
    if (range !== "all") {
      const windowStart = localDateForColumn(
        addMonthsClamped(endDate, -RECURRING_RANGE_MONTHS[range]),
      );
      startDate = formatDateYMDLocal(windowStart);
    }

    // A foreign group is split by the day it was struck on so each part
    // converts at that day's rate; the occurrence threshold is still judged
    // over the whole (payee, category, currency) group, by the window sum.
    const query = `
      SELECT * FROM (
      SELECT
        t.payee_id,
        LOWER(TRIM(COALESCE(p.name, t.payee_name))) as payee_name_normalized,
        COALESCE(p.name, t.payee_name) as payee_name,
        c.name as category_name,
        t.currency_code,
        ${rateBasisColumnsSql("$5")},
        COUNT(*)::int as occurrences,
        SUM(COUNT(*)) OVER (
          PARTITION BY t.payee_id, LOWER(TRIM(COALESCE(p.name, t.payee_name))), COALESCE(p.name, t.payee_name), c.name, t.currency_code
        ) as group_occurrences,
        -- The whole group's total, so the payee's rows arrive in the order its
        -- groups always did and the first one seen names it.
        SUM(SUM(ABS(${REPORTABLE_TX_AMOUNT}))) OVER (
          PARTITION BY t.payee_id, LOWER(TRIM(COALESCE(p.name, t.payee_name))), COALESCE(p.name, t.payee_name), c.name, t.currency_code
        ) as group_total,
        SUM(ABS(${REPORTABLE_TX_AMOUNT})) as total_amount,
        MAX(t.transaction_date) as last_transaction_date,
        (
          SELECT TO_CHAR(MIN(h.transaction_date), 'YYYY-MM-DD')
          FROM transactions h
          LEFT JOIN accounts ha ON ha.id = h.account_id
          WHERE h.user_id = $1
            AND h.transaction_date <= $3
            AND ${HISTORY_REPORTABLE_TX_AMOUNT} < 0
            AND h.is_transfer = false
            AND (h.status IS NULL OR h.status != 'VOID')
            AND h.parent_transaction_id IS NULL
            AND ${HISTORY_INVESTMENT_EXCLUSION_NO_SPLITS}
        ) as history_start
      FROM transactions t
      LEFT JOIN payees p ON p.id = t.payee_id
      LEFT JOIN categories c ON c.id = t.category_id
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.user_id = $1
        AND ($2::date IS NULL OR t.transaction_date >= $2::date)
        AND t.transaction_date <= $3
        AND ${REPORTABLE_TX_AMOUNT} < 0
        AND t.is_transfer = false
        AND (t.status IS NULL OR t.status != 'VOID')
        AND t.parent_transaction_id IS NULL
        AND ${INVESTMENT_EXCLUSION_NO_SPLITS}
        AND (COALESCE(p.name, t.payee_name) IS NOT NULL AND TRIM(COALESCE(p.name, t.payee_name)) != '')
      GROUP BY t.payee_id, LOWER(TRIM(COALESCE(p.name, t.payee_name))), COALESCE(p.name, t.payee_name), c.name, t.currency_code, ${RATE_BASIS_GROUP_BY}
      ) grouped
      WHERE grouped.group_occurrences >= $4
      ORDER BY grouped.group_total DESC, grouped.total_amount DESC
    `;

    interface RawRecurring extends RawRateBasis {
      payee_id: string | null;
      payee_name_normalized: string;
      payee_name: string;
      category_name: string | null;
      occurrences: number;
      total_amount: string;
      last_transaction_date: Date;
      /** The user's first spending row on or before the end date. */
      history_start: string | null;
    }

    const rawResults: RawRecurring[] = await withScopedDb(
      this.dataSource,
      (m) =>
        m.query(query, [
          userId,
          startDate,
          endDate,
          minOccurrences,
          defaultCurrency,
        ]),
    );
    const convert = wholeGroups(
      rawResults,
      await this.currencyService.buildConverter(rawResults, defaultCurrency),
      (row) =>
        `${row.payee_id ?? ""}|${row.payee_name_normalized}|${row.payee_name}|${row.category_name ?? ""}|${row.currency_code}`,
      (row) => [toMoneyNumber(row.total_amount, MONEY_SCALE)],
    );

    const payeeMerged = new Map<
      string,
      {
        payeeName: string;
        payeeId: string | null;
        occurrences: number;
        totalAmount: FxAggregate;
        lastTransactionDate: Date;
        categoryName: string | null;
      }
    >();

    // A row with no rate into the reporting currency is unknown, never its
    // unconverted figure (INV-FX-001): it is in no payee total and no summary,
    // and its currency is named. A payee that also paid in a converted currency
    // keeps that part only.
    const gaps = new ConversionGaps();

    for (const row of rawResults) {
      const totalAmount = convert(
        toMoneyNumber(row.total_amount, MONEY_SCALE),
        row,
      );
      if (totalAmount === null) {
        gaps.record(
          row.currency_code,
          `${row.payee_id ?? ""}|${row.payee_name_normalized}|${row.payee_name}|${row.category_name ?? ""}|${row.currency_code}`,
        );
        continue;
      }
      const key = row.payee_name_normalized;
      const existing = payeeMerged.get(key);
      if (existing) {
        existing.occurrences += row.occurrences;
        existing.totalAmount.addConverted(totalAmount);
        if (
          new Date(row.last_transaction_date) > existing.lastTransactionDate
        ) {
          existing.lastTransactionDate = new Date(row.last_transaction_date);
        }
      } else {
        const sum = new FxAggregate();
        sum.addConverted(totalAmount);
        payeeMerged.set(key, {
          payeeName: row.payee_name,
          payeeId: row.payee_id,
          occurrences: row.occurrences,
          totalAmount: sum,
          lastTransactionDate: new Date(row.last_transaction_date),
          categoryName: row.category_name,
        });
      }
    }

    // The estimate is spread over the months the window actually holds: a
    // preset never claims more months than the user's spending history has
    // (five years over eight months of data would understate it sevenfold),
    // and `all` spans exactly that history.
    const historyStart = rawResults[0]?.history_start ?? null;
    const historyMonths =
      historyStart !== null ? monthsBetween(historyStart, endDate) : null;
    let monthCount: number;
    if (range === "all") {
      monthCount = historyMonths ?? 1;
    } else {
      monthCount = Math.min(
        RECURRING_RANGE_MONTHS[range],
        historyMonths ?? RECURRING_RANGE_MONTHS[range],
      );
    }

    const data: RecurringExpenseItem[] = Array.from(payeeMerged.values())
      .map((row) => {
        const totalAmount = row.totalAmount;
        const occurrences = row.occurrences;
        const frequency = classifyFrequency(occurrences, monthCount);

        return {
          payeeName: row.payeeName,
          payeeId: row.payeeId,
          occurrences,
          totalAmount: totalAmount.knownSubtotalAt(places),
          averageAmount: reportFigure(
            totalAmount.unroundedSubtotal / occurrences,
            places,
          ),
          lastTransactionDate: formatDateYMD(row.lastTransactionDate),
          frequency,
          categoryName: row.categoryName,
        };
      })
      // Largest first, by the merged total: a foreign payee arrives as one
      // part per day it was paid on (issue #2106), so the statement's order of
      // parts no longer ranks the payees.
      .sort((a, b) => b.totalAmount - a.totalAmount);

    // The payees' aggregates folded and rounded once; the estimate divides the
    // unrounded total (docs/specs/report-rounding-and-aggregation.md rules 2
    // and 8).
    const recurring = new FxAggregate();
    for (const row of payeeMerged.values()) recurring.merge(row.totalAmount);
    const knownTotalRecurring = recurring.knownSubtotalAt(places);
    const knownMonthlyEstimate = reportFigure(
      recurring.unroundedSubtotal / monthCount,
      places,
    );

    return {
      data,
      summary: {
        totalRecurring: gaps.headline(knownTotalRecurring),
        knownTotalRecurring,
        monthlyEstimate: gaps.headline(knownMonthlyEstimate),
        knownMonthlyEstimate,
        monthCount,
        uniquePayees: data.length,
      },
      currency: defaultCurrency,
      missingCurrencies: gaps.missingCurrencies,
      excludedCount: gaps.excludedCount,
    };
  }

  async getBillPaymentHistory(
    userId: string,
    startDate: string | undefined,
    endDate: string,
  ): Promise<BillPaymentHistoryResponse> {
    const defaultCurrency =
      await this.currencyService.getDefaultCurrency(userId);
    const places = await this.currencyService.getReportPlaces(defaultCurrency);

    const scheduledQuery = `
      SELECT
        st.id,
        st.name,
        st.amount,
        st.amount_is_estimated,
        st.category_id,
        COALESCE(p.name, st.payee_name) as payee_name
      FROM scheduled_transactions st
      LEFT JOIN payees p ON p.id = st.payee_id
      WHERE st.user_id = $1
        AND st.is_transfer = false
    `;

    interface RawScheduled {
      id: string;
      name: string;
      amount: string;
      amount_is_estimated: boolean;
      category_id: string | null;
      payee_name: string | null;
    }

    const scheduledTx: RawScheduled[] = await withScopedDb(
      this.dataSource,
      (m) => m.query(scheduledQuery, [userId]),
    );

    if (scheduledTx.length === 0) {
      return {
        billPayments: [],
        monthlyTotals: [],
        summary: {
          totalPaid: 0,
          knownTotalPaid: 0,
          totalPayments: 0,
          uniqueBills: 0,
          monthlyAverage: 0,
          knownMonthlyAverage: 0,
        },
        currency: defaultCurrency,
        missingCurrencies: [],
        excludedCount: 0,
      };
    }

    // Keyed by the NORMALIZED name (lowercased, trimmed) because that is what
    // the transaction query below matches on -- but the value keeps the name
    // as the user wrote it. The key is a match key, never a display value:
    // the report once showed the lowercased key as the payee.
    const payeeToScheduled = new Map<
      string,
      {
        id: string;
        name: string;
        payeeName: string;
        amount: number;
        estimated: boolean;
        categoryId: string | null;
        /**
         * The bill's direction, -1 or 1, from its snapshot; null while the
         * snapshot is zero (an estimate saved before any history), when no
         * direction is assumed.
         */
        sign: number | null;
      }
    >();
    scheduledTx.forEach((st) => {
      if (st.payee_name) {
        payeeToScheduled.set(st.payee_name.toLowerCase().trim(), {
          id: st.id,
          name: st.name,
          payeeName: st.payee_name,
          amount: Math.abs(toMoneyNumber(st.amount, MONEY_SCALE)),
          estimated: st.amount_is_estimated === true,
          categoryId: st.category_id,
          sign: Math.sign(toMoneyNumber(st.amount, MONEY_SCALE)) || null,
        });
      }
    });

    let txQuery = `
      SELECT
        t.id,
        t.transaction_date,
        t.currency_code,
        ${rateBasisColumnsSql("$3")},
        ABS(${REPORTABLE_TX_AMOUNT}) as amount,
        SIGN(${REPORTABLE_TX_AMOUNT}) as amount_sign,
        t.category_id,
        ${SPLIT_CATEGORY_LINES} as split_lines,
        LOWER(TRIM(COALESCE(p.name, t.payee_name))) as payee_name_normalized
      FROM transactions t
      LEFT JOIN payees p ON p.id = t.payee_id
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE t.user_id = $1
        AND t.transaction_date <= $2
        AND t.is_transfer = false
        AND (t.status IS NULL OR t.status != 'VOID')
        AND t.parent_transaction_id IS NULL
        AND ${INVESTMENT_EXCLUSION_NO_SPLITS}
        AND ${REPORTABLE_TX_AMOUNT} IS NOT NULL
    `;

    const params: (string | undefined)[] = [userId, endDate, defaultCurrency];

    if (startDate) {
      txQuery += ` AND t.transaction_date >= $4`;
      params.push(startDate);
    }

    interface RawTx extends RawRateBasis {
      id: string;
      transaction_date: Date;
      amount: string;
      amount_sign: string;
      category_id: string | null;
      split_lines:
        { categoryId: string | null; amount: string | number }[] | null;
      payee_name_normalized: string | null;
    }

    const transactions: RawTx[] = await withScopedDb(this.dataSource, (m) =>
      m.query(txQuery, params),
    );
    const convert = await this.currencyService.buildConverter(
      transactions,
      defaultCurrency,
    );

    const billPaymentMap = new Map<
      string,
      {
        id: string;
        name: string;
        payeeName: string;
        payments: { date: Date; amount: number }[];
        paid: FxAggregate;
      }
    >();

    // A payment with no rate into the reporting currency cannot be compared
    // with the bill's amount, so it is neither matched nor missed (INV-FX-001):
    // it is in no bill, month or total, and its currency is named. Only payments
    // to a scheduled payee are counted: any other is not in this report at all.
    const gaps = new ConversionGaps();

    transactions.forEach((tx) => {
      if (!tx.payee_name_normalized) return;
      const scheduled = payeeToScheduled.get(tx.payee_name_normalized);
      if (!scheduled) return;

      // An estimated bill (issue #2096) varies by month by design, so its
      // stored snapshot is no band to match a payment against. Its payments
      // are the ones its estimate reads: to its payee, in its category (the
      // row's, or a split's line in it), in its direction -- not a refund from
      // the biller, nor another purchase there.
      let paidAmount = toMoneyNumber(tx.amount, MONEY_SCALE);
      if (scheduled.estimated) {
        let signed = Number(tx.amount_sign) * paidAmount;
        if (tx.category_id !== scheduled.categoryId) {
          const lines = (tx.split_lines ?? []).filter(
            (line) => line.categoryId === scheduled.categoryId,
          );
          if (lines.length === 0) return;
          signed = sumMoney(
            lines.map((line) => toMoneyNumber(line.amount, MONEY_SCALE)),
            MONEY_SCALE,
          );
        }
        if (scheduled.sign !== null && Math.sign(signed) !== scheduled.sign) {
          return;
        }
        paidAmount = Math.abs(signed);
      }

      const txAmount = convert(paidAmount, tx);
      if (txAmount === null) {
        gaps.record(tx.currency_code);
        return;
      }
      const matches =
        scheduled.estimated ||
        (txAmount >= scheduled.amount * 0.8 &&
          txAmount <= scheduled.amount * 1.2);
      if (matches) {
        let payment = billPaymentMap.get(scheduled.id);
        if (!payment) {
          payment = {
            id: scheduled.id,
            name: scheduled.name,
            payeeName: scheduled.payeeName,
            payments: [],
            paid: new FxAggregate(),
          };
          billPaymentMap.set(scheduled.id, payment);
        }
        payment.payments.push({
          date: new Date(tx.transaction_date),
          amount: txAmount,
        });
        payment.paid.addConverted(txAmount);
      }
    });

    const billPayments: BillPaymentItem[] = Array.from(billPaymentMap.values())
      .filter((bp) => bp.payments.length > 0)
      .map((bp) => {
        const sortedPayments = [...bp.payments].sort(
          (a, b) => b.date.getTime() - a.date.getTime(),
        );
        return {
          scheduledTransactionId: bp.id,
          scheduledTransactionName: bp.name,
          payeeName: bp.payeeName,
          totalPaid: bp.paid.knownSubtotalAt(places),
          paymentCount: bp.payments.length,
          averagePayment: reportFigure(
            bp.paid.unroundedSubtotal / bp.payments.length,
            places,
          ),
          lastPaymentDate: sortedPayments[0]
            ? formatDateYMD(sortedPayments[0].date)
            : null,
        };
      })
      .sort((a, b) => b.totalPaid - a.totalPaid);

    // The month is carried as a key only. It used to ship a
    // `toLocaleDateString("en-US", ...)` label beside it, which was English on
    // every locale; the one consumer builds its own localized label from the
    // key, so the label was dead payload waiting for the next consumer to
    // reach for the obvious field name.
    // Every figure, a bill's, a month's or the window's, is the single
    // rounding of its payments (docs/specs/report-rounding-and-aggregation.md
    // rules 2 and 8).
    const monthlyMap = new Map<string, FxAggregate>();
    const paid = new FxAggregate();
    billPaymentMap.forEach((bp) => {
      paid.merge(bp.paid);
      bp.payments.forEach((payment) => {
        const monthKey = payment.date.toISOString().slice(0, 7);
        const month = monthlyMap.get(monthKey) ?? new FxAggregate();
        month.addConverted(payment.amount);
        monthlyMap.set(monthKey, month);
      });
    });

    const monthlyTotals: MonthlyBillTotal[] = Array.from(monthlyMap.entries())
      .map(([month, total]) => ({
        month,
        total: total.knownSubtotalAt(places),
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const knownTotalPaid = paid.knownSubtotalAt(places);
    const totalPayments = billPayments.reduce(
      (sum, bp) => sum + bp.paymentCount,
      0,
    );
    const monthCount = monthlyTotals.length || 1;

    return {
      billPayments,
      monthlyTotals,
      summary: {
        totalPaid: gaps.headline(knownTotalPaid),
        knownTotalPaid,
        totalPayments,
        uniqueBills: billPayments.length,
        monthlyAverage: gaps.headline(
          reportFigure(paid.unroundedSubtotal / monthCount, places),
        ),
        knownMonthlyAverage: reportFigure(
          paid.unroundedSubtotal / monthCount,
          places,
        ),
      },
      currency: defaultCurrency,
      missingCurrencies: gaps.missingCurrencies,
      excludedCount: gaps.excludedCount,
    };
  }
}
