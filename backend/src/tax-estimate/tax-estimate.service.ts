import { BadRequestException, Injectable } from "@nestjs/common";
import { DataSource, EntityManager, In } from "typeorm";
import { TaxRecurringReportsService } from "../built-in-reports/tax-recurring-reports.service";
import { TaxSummaryResponse } from "../built-in-reports/dto";
import { Category } from "../categories/entities/category.entity";
import { withScopedDb } from "../common/db/scoped-db";
import { todayYMD } from "../common/date-utils";
import { sumMoney } from "../common/round.util";
import { assertHouseholdMemberOwned } from "../household-members/household-member-owned";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import { estimateTax } from "./au-tax-estimate";
import { TAX_YEAR_RATES } from "./au-tax-rates";
import {
  defaultTaxEstimateInputs,
  TAX_ESTIMATE_AMOUNT_FIELDS,
  TaxEstimateInputs,
  TaxEstimateResponse,
  TaxEstimateUnavailableStatus,
} from "./tax-estimate.types";

const DAY_MS = 86_400_000;

/** Days from `from` to `to`, both `YYYY-MM-DD`, counting both. */
function inclusiveDays(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

const answerKey = (year: number, memberId: string | null): string =>
  `${year}:${memberId ?? "self"}`;

@Injectable()
export class TaxEstimateService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly taxReports: TaxRecurringReportsService,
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
    const { inputs, saved, memberCount } = await this.readAnswers(
      userId,
      first.financialYear,
      member,
    );
    const summary =
      inputs.withheldCategoryIds.length === 0
        ? first
        : await this.taxReports.getTaxSummary(
            userId,
            first.financialYear,
            memberId,
            { withheldCategoryIds: inputs.withheldCategoryIds },
          );

    const base = {
      financialYear: summary.financialYear,
      startDate: summary.startDate,
      endDate: summary.endDate,
      householdMemberId: member,
      inputs,
      saved,
    };
    const unavailable = this.unavailableFor(summary, member, memberCount);
    if (unavailable) {
      return { ...base, estimate: null, projection: null, unavailable };
    }

    const today = todayYMD();
    const inProgress = today < summary.endDate;
    const projection =
      inProgress && inputs.projectToFullYear
        ? {
            daysElapsed: inclusiveDays(summary.startDate, today),
            daysInYear: inclusiveDays(summary.startDate, summary.endDate),
          }
        : null;

    const statements = summary.taxStatements;
    const figures = statements.figures;
    const statementIncome = statements.assessableIncome ?? 0;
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
      TAX_YEAR_RATES[summary.financialYear],
      projection ? projection.daysInYear / projection.daysElapsed : 1,
    );
    return { ...base, estimate, projection, unavailable: null };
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
      // One atomic jsonb merge: another year's or person's answers are kept.
      await m.query(
        `INSERT INTO user_preferences (user_id, tax_estimate_inputs)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id) DO UPDATE
           SET tax_estimate_inputs =
             user_preferences.tax_estimate_inputs || EXCLUDED.tax_estimate_inputs`,
        [
          userId,
          JSON.stringify({ [answerKey(year, memberId ?? null)]: inputs }),
        ],
      );
    });
    return this.getEstimate(userId, year, memberId);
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
  }> {
    return withScopedDb(this.dataSource, async (m) => {
      const rows: Array<{
        tax_estimate_inputs: Record<string, Partial<TaxEstimateInputs>>;
      }> = await m.query(
        "SELECT tax_estimate_inputs FROM user_preferences WHERE user_id = $1",
        [userId],
      );
      const memberCount = await m
        .getRepository(HouseholdMember)
        .count({ where: { userId } });
      const stored = rows[0]?.tax_estimate_inputs ?? {};
      const own = stored[answerKey(year, memberId)];
      if (own) {
        return {
          inputs: { ...defaultTaxEstimateInputs(), ...own },
          saved: true,
          memberCount,
        };
      }
      // The year before's answers, without its dollar amounts for the year.
      const previous = stored[answerKey(year - 1, memberId)];
      const inputs = { ...defaultTaxEstimateInputs(), ...previous };
      for (const field of TAX_ESTIMATE_AMOUNT_FIELDS) inputs[field] = 0;
      return {
        inputs: { ...inputs, workRelatedDeductions: null },
        saved: false,
        memberCount,
      };
    });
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
