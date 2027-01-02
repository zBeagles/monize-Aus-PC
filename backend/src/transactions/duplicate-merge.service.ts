import { ConflictException, Injectable } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { addDaysYMD } from "../common/date-utils";
import { returnedRows } from "../common/db/query-result";
import { withScopedDb } from "../common/db/scoped-db";
import { investmentLinkedTransactionExclusion } from "../common/investment-filter.util";
import { LEDGER_TOP_LEVEL_ONLY } from "../common/ledger-balance.sql";
import { tr } from "../i18n/translate";
import { UpdateTransactionDto } from "./dto/update-transaction.dto";
import { DUPLICATE_WINDOW_DAYS, rankDuplicates } from "./duplicate-rank";
import { TransactionsService } from "./transactions.service";

interface Row {
  id: string;
  account_id: string;
  date: string;
  amount: string;
  currency_code: string;
  status: string;
  payee_id: string | null;
  payee_name: string | null;
  category_id: string | null;
  category_name: string | null;
  description: string | null;
  tag_ids: string[];
}

const SELECT = `SELECT t.id, t.account_id,
    TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date, t.amount,
    t.currency_code, t.status, t.payee_id, t.payee_name, t.category_id,
    c.name AS category_name, t.description,
    ARRAY(SELECT tt.tag_id FROM transaction_tags tt
           WHERE tt.transaction_id = t.id) AS tag_ids
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id`;

/** A plain row: no transfer leg, split or trade, and not VOID. */
const PLAIN = `t.status <> 'VOID' AND t.is_transfer = false
  AND t.is_split = false AND ${LEDGER_TOP_LEVEL_ONLY}
  AND ${investmentLinkedTransactionExclusion("t")}`;

/**
 * Folds duplicate register lines into one. The kept row holds its own date and
 * amount and takes only what it lacks; the others are deleted through the
 * ordinary delete, so balances and the Deleted list behave as for any delete.
 * A reconciled line is never offered for deletion.
 */
@Injectable()
export class DuplicateMergeService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transactions: TransactionsService,
  ) {}

  async candidates(userId: string, id: string) {
    const { others } = await this.load(userId, id);
    return others.map((row) => ({
      id: row.id,
      date: row.date,
      amount: Number(row.amount),
      currencyCode: row.currency_code,
      payeeName: row.payee_name,
      categoryName: row.category_name,
      description: row.description,
    }));
  }

  /**
   * One transaction: the rows are locked and re-checked before anything is
   * written, so a line that changed since the popup opened refuses the whole
   * merge, and a failed delete rolls back the rest. No Undo entry (one may not
   * be recorded inside a transaction); Deleted Transactions keeps each line.
   */
  async merge(userId: string, id: string, duplicateIds: string[]) {
    const deferred = {
      accountIds: new Set<string>(),
      securityIds: new Set<string>(),
    };
    const merged = await withScopedDb(this.dataSource, async (m) => {
      const { kept, others } = await this.load(userId, id, true);
      const chosen = others.filter((row) => duplicateIds.includes(row.id));
      if (chosen.length !== new Set(duplicateIds).size) {
        throw this.changed();
      }
      const chosenIds = chosen.map((row) => row.id);
      await this.moveBillClaim(m, kept.id, chosenIds);
      // A receipt on a deleted line would be cascaded away with it.
      await m.query(
        `UPDATE transaction_attachments SET transaction_id = $1
          WHERE transaction_id = ANY($2::uuid[]) AND user_id = $3`,
        [kept.id, chosenIds, userId],
      );
      const fill = this.blanksFrom(kept, chosen);
      // A reconciled row is not edited; the duplicates still go.
      if (kept.status !== "RECONCILED" && Object.keys(fill).length > 0) {
        await this.transactions.update(userId, id, fill, {
          recordHistory: false,
          deferDerivedRecompute: deferred,
        });
      }
      for (const row of chosen) {
        await this.transactions.remove(userId, row.id, {
          recordHistory: false,
          deferDerivedRecompute: deferred,
        });
      }
      return chosen.length;
    });
    await this.transactions.dispatchDeferredRecompute(userId, deferred);
    return { merged };
  }

  private changed() {
    return new ConflictException(
      tr(
        "errors.transactions.duplicateChanged",
        "Those transactions can no longer be merged. Reload and try again.",
      ),
    );
  }

  /** What the kept row lacks and a duplicate has. */
  private blanksFrom(kept: Row, chosen: Row[]): UpdateTransactionDto {
    const first = <T>(read: (row: Row) => T | null | undefined) =>
      chosen.map(read).find((value) => !!value);
    const payee = chosen.find((row) => row.payee_id || row.payee_name);
    const tags = first((row) => (row.tag_ids.length ? row.tag_ids : null));
    return {
      ...(!kept.payee_id && !kept.payee_name && payee
        ? {
            payeeId: payee.payee_id,
            payeeName: payee.payee_name ?? undefined,
          }
        : {}),
      ...(!kept.category_id && first((r) => r.category_id)
        ? { categoryId: first((r) => r.category_id)! }
        : {}),
      ...(!kept.description && first((r) => r.description)
        ? { description: first((r) => r.description)! }
        : {}),
      ...(kept.tag_ids.length === 0 && tags ? { tagIds: tags } : {}),
    } as UpdateTransactionDto;
  }

  /**
   * A bill settled or held by a duplicate stays so, on the kept row. A row can
   * hold one claim, so two of them refuse the merge.
   */
  private async moveBillClaim(
    m: EntityManager,
    keptId: string,
    chosenIds: string[],
  ) {
    const claims = returnedRows<{ transaction_id: string }>(
      await m.query(
        `SELECT transaction_id FROM scheduled_transaction_postings
          WHERE transaction_id = ANY($1::uuid[]) FOR UPDATE`,
        [[keptId, ...chosenIds]],
      ),
    );
    const moving = claims.filter((c) => c.transaction_id !== keptId);
    if (moving.length === 0) return;
    if (claims.length > 1) {
      throw new ConflictException(
        tr(
          "errors.transactions.duplicateBillClaims",
          "These lines pay different bill occurrences, so they are not duplicates.",
        ),
      );
    }
    await m.query(
      `UPDATE scheduled_transaction_postings SET transaction_id = $1
        WHERE transaction_id = $2`,
      [keptId, moving[0].transaction_id],
    );
  }

  private async load(userId: string, id: string, lock = false) {
    const forUpdate = lock ? " FOR UPDATE OF t" : "";
    return withScopedDb(this.dataSource, async (m) => {
      const [kept] = returnedRows<Row>(
        await m.query(
          `${SELECT} WHERE t.id = $1 AND t.user_id = $2 AND ${PLAIN}${forUpdate}`,
          [id, userId],
        ),
      );
      if (!kept) return { kept: {} as Row, others: [] as Row[] };
      const rows = returnedRows<Row>(
        await m.query(
          `${SELECT} WHERE t.user_id = $1 AND t.account_id = $2 AND t.id <> $3
             AND t.transaction_date BETWEEN $4 AND $5
             AND t.status <> 'RECONCILED' AND ${PLAIN}${forUpdate}`,
          [
            userId,
            kept.account_id,
            kept.id,
            addDaysYMD(kept.date, -DUPLICATE_WINDOW_DAYS),
            addDaysYMD(kept.date, DUPLICATE_WINDOW_DAYS),
          ],
        ),
      );
      const shape = (row: Row) => ({
        id: row.id,
        date: row.date,
        amount: Number(row.amount),
        payeeName: row.payee_name,
      });
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        kept,
        others: rankDuplicates(shape(kept), rows.map(shape)).map((ranked) =>
          byId.get(ranked.id)!,
        ),
      };
    });
  }
}
