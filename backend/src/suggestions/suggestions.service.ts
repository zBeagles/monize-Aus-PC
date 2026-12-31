import { Injectable, NotFoundException } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { userTodayYMD } from "../common/users-by-timezone.util";
import {
  investmentLinkedTransactionExclusion,
  reportableTransactionAmountSql,
} from "../common/investment-filter.util";
import { addMonthsClamped } from "../common/recurrence";
import { loadQualifiedCategoryNames } from "../categories/category-name.util";
import { tr } from "../i18n/translate";
import { detectBills, CoveringSchedule } from "./bill-detection.util";
import { CoveringRule, detectRules } from "./rule-detection.util";
import { billKey, ruleKey } from "./keys.util";
import { SuggestionDismissal } from "./suggestion-dismissal.entity";
import {
  BillSuggestion,
  DISMISSAL_YEARS,
  HistoryRow,
  RuleSuggestion,
  SuggestionKind,
  SuggestionList,
} from "./suggestions.types";

/** How far back the detectors read. */
export const SUGGESTION_HISTORY_MONTHS = 24;

/** The most suggestions of one kind a response carries. */
const MAX_SUGGESTIONS = 100;

/**
 * Suggests Bills & Deposits and rules from the user's own transactions. Works
 * with no network: it reads the database and nothing else, and it writes only
 * dismissals, never a schedule or a rule.
 */
@Injectable()
export class SuggestionsService {
  constructor(private readonly dataSource: DataSource) {}

  getBills(userId: string): Promise<SuggestionList<BillSuggestion>> {
    return this.list<BillSuggestion>(userId, "bill");
  }

  getRules(userId: string): Promise<SuggestionList<RuleSuggestion>> {
    return this.list<RuleSuggestion>(userId, "rule");
  }

  async dismiss(
    userId: string,
    kind: SuggestionKind,
    key: string,
  ): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      // Recomputed here so the stored copy is the server's, never the caller's.
      const suggestion = (await this.detect(m, userId, kind)).find(
        (s) => s.key === key,
      );
      if (!suggestion) {
        throw new NotFoundException(
          tr(
            "errors.suggestions.notFound",
            "That suggestion no longer exists.",
          ),
        );
      }
      await m.query(
        `INSERT INTO suggestion_dismissals (user_id, kind, signature, snapshot, expires_at)
         VALUES ($1, $2, $3, $4, NOW() + make_interval(years => $5))
         ON CONFLICT (user_id, signature)
         DO UPDATE SET snapshot = EXCLUDED.snapshot, dismissed_at = NOW(),
                       expires_at = EXCLUDED.expires_at`,
        [userId, kind, key, JSON.stringify(suggestion), DISMISSAL_YEARS],
      );
    });
  }

  /** Forget a dismissal: the suggestion may be offered again. */
  async restore(userId: string, id: string): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      await m.getRepository(SuggestionDismissal).delete({ id, userId });
    });
  }

  private list<T extends BillSuggestion | RuleSuggestion>(
    userId: string,
    kind: SuggestionKind,
  ): Promise<SuggestionList<T>> {
    return withScopedDb(this.dataSource, async (m) => {
      await m.query(
        "DELETE FROM suggestion_dismissals WHERE user_id = $1 AND expires_at <= NOW()",
        [userId],
      );
      const dismissals = await m.getRepository(SuggestionDismissal).find({
        where: { userId, kind },
        order: { dismissedAt: "DESC" },
      });
      const keyOf = (s: BillSuggestion | RuleSuggestion) =>
        kind === "bill"
          ? billKey(s as BillSuggestion)
          : ruleKey(s as RuleSuggestion);
      const hidden = new Set(dismissals.map((d) => keyOf(d.snapshot)));
      const suggestions = (await this.detect(m, userId, kind))
        .filter((s) => !hidden.has(s.key))
        .slice(0, MAX_SUGGESTIONS) as T[];
      return {
        suggestions,
        dismissed: dismissals.map((d) => ({
          id: d.id,
          dismissedAt: d.dismissedAt.toISOString(),
          expiresAt: d.expiresAt.toISOString(),
          suggestion: { ...d.snapshot, key: keyOf(d.snapshot) } as T,
        })),
      };
    });
  }

  private async detect(
    m: EntityManager,
    userId: string,
    kind: SuggestionKind,
  ): Promise<(BillSuggestion | RuleSuggestion)[]> {
    const today = await userTodayYMD(m, userId);
    const rows = await this.history(
      m,
      userId,
      addMonthsClamped(today, -SUGGESTION_HISTORY_MONTHS),
    );
    const names = await loadQualifiedCategoryNames(m, userId, {
      holder: "category",
    });
    return kind === "bill"
      ? detectBills(rows, await this.schedules(m, userId), names, today)
      : detectRules(rows, await this.rules(m, userId), names);
  }

  private async history(
    m: EntityManager,
    userId: string,
    startDate: string,
  ): Promise<HistoryRow[]> {
    const amount = reportableTransactionAmountSql("t", "reportable_split");
    const rows: Record<string, string | boolean | null>[] = await m.query(
      `SELECT t.id, t.account_id, a.name AS account_name, t.payee_id,
              COALESCE(t.payee_name, p.name) AS payee_name,
              p.default_category_id, t.category_id, t.currency_code,
              TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date,
              CASE WHEN t.is_transfer THEN t.amount ELSE ${amount} END AS amount,
              t.is_transfer, linked.account_id AS linked_account_id,
              other.name AS linked_account_name
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id AND a.is_closed = false
         LEFT JOIN payees p ON p.id = t.payee_id
         LEFT JOIN transactions linked ON linked.id = t.linked_transaction_id
         LEFT JOIN accounts other
                ON other.id = linked.account_id AND other.is_closed = false
        WHERE t.user_id = $1 AND t.transaction_date >= $2
          AND t.status != 'VOID' AND t.parent_transaction_id IS NULL
          AND ${investmentLinkedTransactionExclusion("t")}
        ORDER BY t.transaction_date, t.id`,
      [userId, startDate],
    );
    return rows
      .filter((r) => r.amount !== null)
      .map((r) => ({
        id: r.id as string,
        accountId: r.account_id as string,
        accountName: r.account_name as string,
        payeeId: (r.payee_id as string | null) ?? null,
        payeeName: (r.payee_name as string | null) ?? null,
        payeeDefaultCategoryId:
          (r.default_category_id as string | null) ?? null,
        categoryId: (r.category_id as string | null) ?? null,
        currencyCode: r.currency_code as string,
        date: r.date as string,
        amount: Number(r.amount),
        isTransfer: r.is_transfer === true,
        // A closed or missing other side is no transfer target.
        linkedAccountId: r.linked_account_name
          ? (r.linked_account_id as string)
          : null,
        linkedAccountName: (r.linked_account_name as string | null) ?? null,
      }));
  }

  private async schedules(
    m: EntityManager,
    userId: string,
  ): Promise<CoveringSchedule[]> {
    const rows: Record<string, string | null>[] = await m.query(
      `SELECT account_id, payee_id, payee_name, name, amount
         FROM scheduled_transactions
        WHERE user_id = $1 AND is_active = true AND is_transfer = false`,
      [userId],
    );
    return rows.map((r) => ({
      accountId: r.account_id as string,
      payeeId: r.payee_id,
      payeeName: r.payee_name,
      name: r.name ?? "",
      amount: Number(r.amount),
    }));
  }

  private async rules(
    m: EntityManager,
    userId: string,
  ): Promise<CoveringRule[]> {
    const rows: Record<string, unknown>[] = await m.query(
      `SELECT condition, actions,
              TO_CHAR(active_from, 'YYYY-MM-DD') AS active_from,
              TO_CHAR(active_to, 'YYYY-MM-DD') AS active_to
         FROM transaction_rules WHERE user_id = $1 AND enabled = true`,
      [userId],
    );
    return rows.flatMap((r) => {
      const condition = r.condition as CoveringRule["condition"];
      // A restored support backup can hold an empty definition.
      if (!condition || Object.keys(condition).length === 0) return [];
      return [
        {
          condition,
          activeFrom: r.active_from as string | null,
          activeTo: r.active_to as string | null,
          actionTypes: ((r.actions as { type: string }[]) ?? []).map(
            (a) => a.type,
          ),
        },
      ];
    });
  }
}
