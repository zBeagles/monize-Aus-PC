import { createHash } from "crypto";
import { HttpException, Injectable, Logger } from "@nestjs/common";
import { DataSource } from "typeorm";
import { BuiltInReportsService } from "../built-in-reports/built-in-reports.service";
import { addDaysYMD } from "../common/date-utils";
import { withScopedDb } from "../common/db/scoped-db";
import { userTodayYMD } from "../common/users-by-timezone.util";
import { FireProgress } from "./entities/fire-progress.entity";
import { FireService } from "./fire.service";
import {
  FireActualSpending,
  FireInputs,
  FireProgressPoint,
  FireProgressReport,
} from "./fire-types";

/** The most months of spending averaged into a year's figure. */
export const SPENDING_MONTHS = 12;

/** A calendar month as a count, so months can be stepped and compared. */
function monthIndex(ymd: string): number {
  return Number(ymd.slice(0, 4)) * 12 + Number(ymd.slice(5, 7)) - 1;
}

function monthStart(index: number): string {
  const year = Math.floor(index / 12);
  const month = String((index % 12) + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

/**
 * Whole months to average: up to twelve, ending with last month, starting no
 * earlier than the first month recorded from its first day. null when there
 * is no whole month yet.
 */
export function spendingWindow(
  today: string,
  firstTransaction: string | null,
): { from: string; to: string; months: number } | null {
  if (!firstTransaction) return null;
  const end = monthIndex(today);
  const firstWhole =
    monthIndex(firstTransaction) + (firstTransaction.endsWith("-01") ? 0 : 1);
  const start = Math.max(end - SPENDING_MONTHS, firstWhole);
  if (start >= end) return null;
  return {
    from: monthStart(start),
    to: addDaysYMD(monthStart(end), -1),
    months: end - start,
  };
}

/**
 * Tells one set of assumptions from another without storing them. The safe
 * withdrawal rate is left out: it moves no figure that is recorded.
 */
export function fingerprintOf(inputs: FireInputs): string {
  const { safeWithdrawalRate: _unused, ...assumptions } = inputs;
  return createHash("sha256").update(JSON.stringify(assumptions)).digest("hex");
}

/**
 * What ties the FIRE planner to the owner's records over time
 * (docs/specs/fire-projection.md sections 8a and 9): their actual spending,
 * and where each saved scenario stood month by month.
 */
@Injectable()
export class FireTrackingService {
  private readonly logger = new Logger(FireTrackingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly fireService: FireService,
    private readonly reports: BuiltInReportsService,
  ) {}

  /**
   * Recent spending by category from the Spending by Category report, so the
   * planner and the report can never disagree. Transfers are not spending,
   * loan repayments recorded as transfers included.
   */
  async actualSpending(userId: string): Promise<FireActualSpending> {
    const window = await withScopedDb(this.dataSource, async (m) => {
      const [row]: { first: string | null }[] = await m.query(
        `SELECT TO_CHAR(MIN(transaction_date), 'YYYY-MM-DD') AS first
           FROM transactions
          WHERE user_id = $1 AND status <> 'VOID'`,
        [userId],
      );
      return spendingWindow(await userTodayYMD(m, userId), row?.first ?? null);
    });
    if (!window) return { window: null };
    const report = await this.reports.getSpendingByCategory(
      userId,
      window.from,
      window.to,
      { rollupToParent: false },
    );
    return {
      window,
      currency: report.currency,
      categories: report.data.map((c) => ({
        id: c.categoryId,
        name: c.categoryName,
        total: c.total,
      })),
      missingCurrencies: report.missingCurrencies,
    };
  }

  /**
   * Projects every saved scenario as it stands, keeps the answer as this
   * month's row, and returns every month kept. A scenario that cannot be
   * projected is named with the reason and leaves its earlier rows alone.
   */
  async recordProgress(userId: string): Promise<FireProgressReport> {
    const scenarios = await this.fireService.findAll(userId);
    const month = await withScopedDb(this.dataSource, async (m) =>
      monthStart(monthIndex(await userTodayYMD(m, userId))),
    );
    const notRecorded: FireProgressReport["notRecorded"] = [];
    for (const scenario of scenarios) {
      try {
        const { summary } = await this.fireService.project(
          userId,
          scenario.inputs,
        );
        // One statement: the unique index settles two windows recording the
        // same month, and reading the scenario in it means one deleted since
        // it was listed adds nothing.
        await withScopedDb(this.dataSource, (m) =>
          m.query(
            `INSERT INTO fire_progress
               (user_id, scenario_id, month, fire_year, funds_run_out_year, inputs_fingerprint)
             SELECT s.user_id, s.id, $3::date, $4::integer, $5::integer, $6
               FROM fire_scenarios s
              WHERE s.id = $2 AND s.user_id = $1
             ON CONFLICT (scenario_id, month) DO UPDATE
               SET fire_year = EXCLUDED.fire_year,
                   funds_run_out_year = EXCLUDED.funds_run_out_year,
                   inputs_fingerprint = EXCLUDED.inputs_fingerprint`,
            [
              userId,
              scenario.id,
              month,
              summary.fireYear,
              summary.fundsRunOutYear,
              fingerprintOf(scenario.inputs),
            ],
          ),
        );
      } catch (error) {
        // A refusal (an account with no price) is the owner's to fix and says
        // how; anything else is a fault, logged and left without a reason.
        const refused = error instanceof HttpException;
        if (!refused) {
          this.logger.error(
            `FIRE progress for scenario ${scenario.id} was not recorded`,
            error instanceof Error ? error.stack : String(error),
          );
        }
        notRecorded.push({
          scenarioId: scenario.id,
          name: scenario.name,
          reason: refused ? error.message : null,
        });
      }
    }
    const rows = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(FireProgress).find({
        where: { userId },
        order: { month: "ASC" },
      }),
    );
    return {
      scenarios: scenarios.map((s) => ({
        scenarioId: s.id,
        name: s.name,
        points: toPoints(rows.filter((r) => r.scenarioId === s.id)),
      })),
      notRecorded,
    };
  }
}

/** Rows in month order, each marked where the assumptions had been changed. */
export function toPoints(
  rows: Pick<
    FireProgress,
    "month" | "fireYear" | "fundsRunOutYear" | "inputsFingerprint"
  >[],
): FireProgressPoint[] {
  return rows.map((r, i) => ({
    month: r.month.slice(0, 7),
    fireYear: r.fireYear,
    fundsRunOutYear: r.fundsRunOutYear,
    assumptionsChanged:
      i > 0 && rows[i - 1].inputsFingerprint !== r.inputsFingerprint,
  }));
}
