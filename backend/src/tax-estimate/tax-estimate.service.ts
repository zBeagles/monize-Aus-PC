import { BadRequestException, Injectable } from "@nestjs/common";
import { DataSource, EntityManager, In } from "typeorm";
import { TaxRecurringReportsService } from "../built-in-reports/tax-recurring-reports.service";
import { TaxSummaryResponse } from "../built-in-reports/dto";
import { Category } from "../categories/entities/category.entity";
import { withScopedDb } from "../common/db/scoped-db";
import { todayYMD } from "../common/date-utils";
import { roundMoney, sumMoney } from "../common/round.util";
import { financialYearOf } from "../common/financial-year.util";
import { assertHouseholdMemberOwned } from "../household-members/household-member-owned";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import { SuperCarryForwardService } from "../superannuation/super-carry-forward.service";
import { division293Tax } from "../superannuation/super-law";
import { estimateTax } from "./au-tax-estimate";
import { FIRST_TAX_YEAR, TAX_YEAR_RATES, TaxYearRates } from "./au-tax-rates";
import {
  defaultTaxEstimateInputs,
  TAX_ESTIMATE_AMOUNT_FIELDS,
  TaxEstimateDivision293,
  TaxEstimateInputs,
  TaxEstimateResponse,
  TaxEstimateUnavailableStatus,
  TaxEstimateYearRates,
} from "./tax-estimate.types";

const DAY_MS = 86_400_000;

/** Days from `from` to `to`, both `YYYY-MM-DD`, counting both. */
function inclusiveDays(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

/**
 * One stored answer set. The person and year are values, not only the key: a
 * restore gives members and categories new ids and rewrites values, never keys.
 */
interface StoredAnswers {
  year: number;
  memberId: string | null;
  inputs: Partial<TaxEstimateInputs>;
}

/** The owner's replacement brackets for a year, shared by every person. */
interface StoredRates {
  year: number;
  rates: TaxEstimateYearRates;
}

const ratesKey = (year: number): string => `rates:${year}`;

const answerKey = (year: number, memberId: string | null): string =>
  `${year}:${memberId ?? "self"}`;

/** The year's answers for a person: the current key's, else one naming them. */
function findAnswers(
  stored: Record<string, StoredAnswers>,
  year: number,
  memberId: string | null,
): Partial<TaxEstimateInputs> | undefined {
  const names = (entry?: StoredAnswers) =>
    entry?.year === year && entry.memberId === memberId;
  const current = stored[answerKey(year, memberId)];
  return (names(current) ? current : Object.values(stored).find(names))?.inputs;
}

@Injectable()
export class TaxEstimateService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly taxReports: TaxRecurringReportsService,
    private readonly carryForward: SuperCarryForwardService,
  ) {}

  /** The estimate for one year and person, with the answers it used. */
  async getEstimate(
    userId: string,
    year?: number,
    memberId?: string,
  ): Promise<TaxEstimateResponse> {
    // The summary names the year, checks the member is the caller's and says
    // which currency and year start its figures are in; the answers are then
    // read for that year and the summary re-read with the withheld categories.
    const first = await this.taxReports.getTaxSummary(userId, year, memberId);
    const member = memberId ?? null;
    const { inputs, saved, memberCount, custom, firstDate } =
      await this.readAnswers(userId, first.financialYear, member);
    const legislated: TaxYearRates | undefined =
      TAX_YEAR_RATES[first.financialYear];
    const rates: TaxYearRates | undefined = legislated && {
      ...legislated,
      ...custom,
    };
    const today = todayYMD();
    const projecting = inputs.projectToFullYear && today < first.endDate;
    // A projection scales what has happened: a row already entered for a later
    // date must not be scaled up again.
    const summary =
      inputs.withheldCategoryIds.length === 0 && !projecting
        ? first
        : await this.taxReports.getTaxSummary(
            userId,
            first.financialYear,
            memberId,
            {
              withheldCategoryIds: inputs.withheldCategoryIds,
              ...(projecting ? { through: today } : {}),
            },
          );

    const base = {
      financialYear: summary.financialYear,
      firstYear: this.firstYear(summary.financialYear, firstDate, today),
      rates: rates
        ? {
            brackets: rates.brackets,
            medicareLevyRate: rates.medicareLevyRate,
            medicareLowerThreshold: rates.medicareLowerThreshold,
            custom: !!custom,
          }
        : null,
      studyLoanIncluded: !!rates?.studyLoan,
      startDate: summary.startDate,
      endDate: summary.endDate,
      householdMemberId: member,
      inputs,
      saved,
    };
    const unavailable = this.unavailableFor(summary, member, memberCount);
    if (unavailable) {
      return {
        ...base,
        estimate: null,
        incomeTransactions: [],
        taxPaidTransactions: [],
        statements: [],
        division293: null,
        projection: null,
        unavailable,
      };
    }

    const projection = projecting
      ? {
          daysElapsed: inclusiveDays(summary.startDate, today),
          daysInYear: inclusiveDays(summary.startDate, summary.endDate),
        }
      : null;

    const statements = summary.taxStatements;
    const figures = statements.figures;
    const statementIncome = statements.assessableIncome ?? 0;
    const scale = projection
      ? projection.daysInYear / projection.daysElapsed
      : 1;
    const estimate = estimateTax(
      {
        categoryIncome: sumMoney(
          [summary.totals.income as number, -statementIncome],
          2,
        ),
        statementIncome,
        recordedDeductions: summary.totals.deductible as number,
        recordedWithheld: summary.taxWithheld ?? 0,
        frankingCredits: figures.frankingCredits ?? 0,
        tfnWithheld: figures.tfnAmountsWithheld ?? 0,
        foreignTaxOffset: figures.foreignIncomeTaxOffset ?? 0,
      },
      inputs,
      rates as TaxYearRates,
      scale,
    );
    const division293 = await this.division293(
      userId,
      summary.financialYear,
      member,
      inputs,
      estimate.taxableIncome,
      scale,
      projecting ? today : undefined,
    );
    return {
      ...base,
      estimate,
      incomeTransactions: summary.incomeTransactions,
      taxPaidTransactions: summary.taxPaidTransactions,
      statements: summary.taxStatements.rows,
      division293,
      projection,
      unavailable: null,
    };
  }

  private async division293(
    userId: string,
    year: number,
    member: string | null,
    inputs: TaxEstimateInputs,
    taxableIncome: number,
    scale: number,
    through: string | undefined,
  ): Promise<TaxEstimateDivision293 | null> {
    const income = sumMoney(
      [
        taxableIncome,
        inputs.reportableFringeBenefits,
        inputs.netInvestmentLoss,
      ],
      2,
    );
    if (division293Tax(year, income, 0) === null) return null;
    const typed = inputs.concessionalContributions;
    const { contributions, recorded } =
      typed === null
        ? await this.recordedContributions(userId, year, member, scale, through)
        : { contributions: typed, recorded: null };
    return {
      income,
      contributions,
      recorded,
      typed: typed !== null,
      tax:
        contributions === null
          ? null
          : division293Tax(year, income, contributions),
    };
  }

  /**
   * The person's recorded contributions, and the part that counts: excess
   * concessional contributions are not counted for Division 293. The counted
   * part is unknown when nothing is recorded, or when the records pass the cap
   * and what may be carried is unknown.
   */
  private async recordedContributions(
    userId: string,
    year: number,
    member: string | null,
    scale: number,
    through: string | undefined,
  ): Promise<{ contributions: number | null; recorded: number | null }> {
    const { people } = await this.carryForward.getYear(userId, year, through);
    const own = people.find((p) => p.householdMemberId === member);
    if (!own || own.contributed === null) {
      return { contributions: null, recorded: null };
    }
    const recorded = roundMoney(own.contributed * scale, 2);
    const contributions =
      own.availableCap !== null
        ? Math.min(recorded, own.availableCap)
        : recorded > own.cap
          ? null
          : recorded;
    return { contributions, recorded };
  }

  /** Save one year's answers for one person. */
  async saveInputs(
    userId: string,
    inputs: TaxEstimateInputs,
    year: number,
    memberId?: string,
  ): Promise<TaxEstimateResponse> {
    await withScopedDb(this.dataSource, async (m) => {
      if (memberId) await assertHouseholdMemberOwned(m, userId, memberId);
      await this.assertCategoriesOwned(m, userId, inputs.withheldCategoryIds);
      await this.merge(m, userId, answerKey(year, memberId ?? null), {
        year,
        memberId: memberId ?? null,
        inputs,
      });
    });
    return this.getEstimate(userId, year, memberId);
  }

  /** Replace one year's brackets and levy rate, or put the legislated back. */
  async saveRates(
    userId: string,
    year: number,
    rates: TaxEstimateYearRates | null,
    memberId?: string,
  ): Promise<TaxEstimateResponse> {
    if (!TAX_YEAR_RATES[year]) {
      throw new BadRequestException("No tax rates for this year");
    }
    await withScopedDb(this.dataSource, async (m) => {
      if (!rates) {
        await this.removeRates(m, userId, year);
        return;
      }
      const sorted = [...rates.brackets].sort(
        (a, b) => a.threshold - b.threshold,
      );
      // Brackets equal to the legislated ones are not an override.
      const legislated = TAX_YEAR_RATES[year];
      const unchanged =
        rates.medicareLevyRate === legislated.medicareLevyRate &&
        rates.medicareLowerThreshold === legislated.medicareLowerThreshold &&
        sorted.length === legislated.brackets.length &&
        sorted.every(
          (band, i) =>
            band.threshold === legislated.brackets[i].threshold &&
            band.rate === legislated.brackets[i].rate,
        );
      if (unchanged) {
        await this.removeRates(m, userId, year);
        return;
      }
      await this.merge(m, userId, ratesKey(year), {
        year,
        rates: {
          brackets: sorted,
          medicareLevyRate: rates.medicareLevyRate,
          medicareLowerThreshold: rates.medicareLowerThreshold,
        },
      });
    });
    return this.getEstimate(userId, year, memberId);
  }

  private async removeRates(
    m: EntityManager,
    userId: string,
    year: number,
  ): Promise<void> {
    await m.query(
      `UPDATE user_preferences
         SET tax_estimate_inputs = tax_estimate_inputs - $2::text
       WHERE user_id = $1`,
      [userId, ratesKey(year)],
    );
  }

  /** One atomic jsonb merge: every other key of the column is kept. */
  private async merge(
    m: EntityManager,
    userId: string,
    key: string,
    value: StoredAnswers | StoredRates,
  ): Promise<void> {
    await m.query(
      `INSERT INTO user_preferences (user_id, tax_estimate_inputs)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (user_id) DO UPDATE
         SET tax_estimate_inputs =
           user_preferences.tax_estimate_inputs || EXCLUDED.tax_estimate_inputs`,
      [userId, JSON.stringify({ [key]: value })],
    );
  }

  /** The earliest year offered: the first ledger record's, within the rates. */
  private firstYear(
    year: number,
    firstDate: string | null,
    today: string,
  ): number {
    const recorded = firstDate
      ? financialYearOf(firstDate, 7)
      : financialYearOf(today, 7);
    return Math.max(FIRST_TAX_YEAR, Math.min(recorded, year));
  }

  private async assertCategoriesOwned(
    m: EntityManager,
    userId: string,
    ids: string[],
  ): Promise<void> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return;
    const owned = await m
      .getRepository(Category)
      .count({ where: { userId, id: In(unique) } });
    if (owned !== unique.length) {
      throw new BadRequestException("Category not found");
    }
  }

  private async readAnswers(
    userId: string,
    year: number,
    memberId: string | null,
  ): Promise<{
    inputs: TaxEstimateInputs;
    saved: boolean;
    memberCount: number;
    custom: TaxEstimateYearRates | undefined;
    firstDate: string | null;
  }> {
    return withScopedDb(this.dataSource, async (m) => {
      const rows: Array<{
        tax_estimate_inputs: Record<string, StoredAnswers>;
      }> = await m.query(
        "SELECT tax_estimate_inputs FROM user_preferences WHERE user_id = $1",
        [userId],
      );
      const memberCount = await m
        .getRepository(HouseholdMember)
        .count({ where: { userId } });
      const stored = rows[0]?.tax_estimate_inputs ?? {};
      const custom = (stored[ratesKey(year)] as unknown as StoredRates)?.rates;
      // The first year with anything recorded: includes VOID rows, and a
      // tax statement's year counts as its closing June.
      const [earliest]: Array<{ first_date: string | null }> = await m.query(
        `SELECT TO_CHAR(LEAST(
           (SELECT MIN(transaction_date) FROM transactions WHERE user_id = $1),
           (SELECT MIN(transaction_date) FROM investment_transactions
             WHERE user_id = $1),
           (SELECT MAKE_DATE(MIN(financial_year), 6, 30)
              FROM investment_tax_statements WHERE user_id = $1)
         ), 'YYYY-MM-DD') AS first_date`,
        [userId],
      );
      const own = findAnswers(stored, year, memberId);
      let inputs: TaxEstimateInputs = {
        ...defaultTaxEstimateInputs(),
        ...own,
      };
      if (!own) {
        // The year before's answers, without its dollar amounts for the year.
        inputs = {
          ...inputs,
          ...findAnswers(stored, year - 1, memberId),
          workRelatedDeductions: null,
          concessionalContributions: null,
        };
        for (const field of TAX_ESTIMATE_AMOUNT_FIELDS) inputs[field] = 0;
      }
      return {
        inputs: {
          ...inputs,
          withheldCategoryIds: await this.existingCategories(
            m,
            userId,
            inputs.withheldCategoryIds,
          ),
        },
        saved: !!own,
        memberCount,
        custom,
        firstDate: earliest?.first_date ?? null,
      };
    });
  }

  /** The ids that still name a category: a deleted one must not block a save. */
  private async existingCategories(
    m: EntityManager,
    userId: string,
    ids: string[],
  ): Promise<string[]> {
    if (ids.length === 0) return [];
    const found = await m
      .getRepository(Category)
      .find({ where: { userId, id: In(ids) }, select: { id: true } });
    return found.map((category) => category.id);
  }

  private unavailableFor(
    summary: TaxSummaryResponse,
    memberId: string | null,
    memberCount: number,
  ): TaxEstimateResponse["unavailable"] {
    const because = (
      status: TaxEstimateUnavailableStatus,
      currencies: string[] = [],
    ) => ({ status, currencies });
    if (!TAX_YEAR_RATES[summary.financialYear]) {
      return because("unsupportedYear");
    }
    if (summary.financialYearStartMonth !== 7) {
      return because("financialYearNotJuly");
    }
    if (summary.currency !== "AUD") return because("currencyNotAud");
    if (memberCount > 0 && !memberId) return because("choosePerson");
    if (todayYMD() < summary.startDate) return because("notStarted");
    if (
      summary.totals.income === null ||
      summary.totals.deductible === null ||
      !summary.taxStatements.complete
    ) {
      return because("missingRates", summary.missingCurrencies);
    }
    return null;
  }
}
