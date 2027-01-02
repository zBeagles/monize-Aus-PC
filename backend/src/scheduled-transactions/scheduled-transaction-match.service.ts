import { investmentLinkedTransactionExclusion } from "../common/investment-filter.util";
import { loadHeldSlots } from "./held-occurrences";
import { moneyDecimalsForCode } from "../common/currency-places.util";
import { loadCurrencyPlaces } from "../common/currency-places.util";
import { Injectable, Logger } from "@nestjs/common";
import { TransactionStatus } from "../transactions/entities/transaction.entity";
import { UpdateTransactionDto } from "../transactions/dto/update-transaction.dto";
import { TransactionsService } from "../transactions/transactions.service";
import { ScheduledTransactionOverride } from "./entities/scheduled-transaction-override.entity";
import { DataSource, In } from "typeorm";
import { addDaysYMD } from "../common/date-utils";
import { returnedRows } from "../common/db/query-result";
import { withScopedDb } from "../common/db/scoped-db";
import { ensureYMD } from "../common/recurrence";
import { ScheduledTransaction } from "./entities/scheduled-transaction.entity";
import { MatchScheduledTransactionDto } from "./dto/match-scheduled-transaction.dto";
import {
  MATCHABLE_TRANSACTION_WHERE,
  lockMatchableTransaction,
  noLongerAMatch,
} from "./matchable-transaction";
import {
  MERGE_HORIZON_DAYS,
  MatchCandidate,
  mergeOptions,
  pickMatch,
} from "./scheduled-transaction-match";
import { ScheduledTransactionsService } from "./scheduled-transactions.service";

export interface HeldMatch {
  name: string;
  dueDate: string;
}

interface PendingRow {
  id: string;
  transaction_id: string;
  scheduled_transaction_id: string;
  original_date: string;
  next_due_date: string;
  date: string;
  amount: string;
  status: string;
  payable: boolean;
}

interface Resolved {
  date: string;
  amount: number;
  accountId: string;
  reconciled: boolean;
  match: MatchCandidate | null;
  options: MatchCandidate[];
}

interface Subject {
  id: string;
  status: string;
  account_id: string;
  date: string;
  amount: string;
  currency_code: string;
  payee_id: string | null;
  payee_name: string | null;
}

/**
 * Finds the bill or deposit a register transaction pays (suggested, or chosen
 * by hand), and records it. Only a plain schedule (no transfer, split or trade) is offered.
 */
@Injectable()
export class ScheduledTransactionMatchService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scheduled: ScheduledTransactionsService,
    private readonly transactions: TransactionsService,
  ) {}

  private readonly logger = new Logger(ScheduledTransactionMatchService.name);

  async findMatch(
    userId: string,
    transactionId: string,
  ): Promise<{
    match: MatchCandidate | null;
    options: MatchCandidate[];
    held: HeldMatch | null;
  }> {
    const held = await this.findHeld(userId, transactionId);
    if (held) return { match: null, options: [], held };
    const found = await this.resolve(userId, transactionId);
    return {
      match: found?.match ?? null,
      options: found?.options ?? [],
      held: null,
    };
  }

  /**
   * Takes the occurrence, if it can still take this transaction. A reconciled
   * transaction pays it now. Any other holds it and takes the bill's payee,
   * category, tags and description; it is paid once reconciled (`finalise`).
   */
  async match(
    userId: string,
    transactionId: string,
    expected: MatchScheduledTransactionDto,
  ): Promise<{ held: boolean }> {
    const found = await this.resolve(userId, transactionId);
    const stillOffered = found?.options.some(
      (o) =>
        o.scheduledTransactionId === expected.scheduledTransactionId &&
        o.originalDate === expected.originalDate,
    );
    if (!found || !stillOffered) throw noLongerAMatch();
    if (found.reconciled) {
      await this.pay(userId, transactionId, found, expected);
      return { held: false };
    }

    // One transaction: a refused detail copy leaves no hold behind.
    await withScopedDb(this.dataSource, async () => {
      await this.hold(userId, transactionId, found.accountId, expected);
      await this.copyBillDetails(userId, transactionId, expected);
    });
    return { held: true };
  }

  /** Releases a held occurrence. The copied details stay on the transaction. */
  async unmatch(userId: string, transactionId: string): Promise<void> {
    await withScopedDb(this.dataSource, (m) =>
      m.query(
        `DELETE FROM scheduled_transaction_postings p
          USING scheduled_transactions s
          WHERE p.pending AND p.transaction_id = $1
            AND s.id = p.scheduled_transaction_id AND s.user_id = $2`,
        [transactionId, userId],
      ),
    );
  }

  /**
   * Pays every held occurrence whose transaction is now reconciled, and drops a
   * hold that no longer means anything (the transaction was voided or moved to
   * another account, or the schedule moved past the occurrence). A payment that
   * cannot be made keeps its hold and is tried again next time.
   */
  async finalise(userId: string): Promise<void> {
    const rows = await withScopedDb(this.dataSource, async (m) =>
      returnedRows<PendingRow>(
        await m.query(
          `SELECT p.id, p.transaction_id, p.scheduled_transaction_id,
                  TO_CHAR(p.original_due_date, 'YYYY-MM-DD') AS original_date,
                  TO_CHAR(s.next_due_date, 'YYYY-MM-DD') AS next_due_date,
                  TO_CHAR(t.transaction_date, 'YYYY-MM-DD') AS date,
                  t.amount, t.status,
                  (t.account_id = s.account_id
                   AND NOT t.is_transfer AND NOT t.is_split
                   AND ${investmentLinkedTransactionExclusion("t")}) AS payable
             FROM scheduled_transaction_postings p
             JOIN scheduled_transactions s ON s.id = p.scheduled_transaction_id
             JOIN transactions t ON t.id = p.transaction_id
            WHERE p.pending AND s.user_id = $1`,
          [userId],
        ),
      ),
    );
    for (const row of rows ?? []) {
      if (
        row.status === TransactionStatus.VOID ||
        !row.payable ||
        row.original_date !== row.next_due_date
      ) {
        await withScopedDb(this.dataSource, (m) =>
          m.query(
            `DELETE FROM scheduled_transaction_postings
              WHERE id = $1 AND pending`,
            [row.id],
          ),
        );
        continue;
      }
      if (row.status !== TransactionStatus.RECONCILED) continue;
      try {
        await this.pay(
          userId,
          row.transaction_id,
          { date: row.date, amount: Number(row.amount) },
          {
            scheduledTransactionId: row.scheduled_transaction_id,
            originalDate: row.original_date,
          },
        );
      } catch (error) {
        this.logger.warn(
          `Held match ${row.id} could not be paid: ` +
            (error instanceof Error ? error.message : String(error)),
        );
      }
    }
  }

  private async pay(
    userId: string,
    transactionId: string,
    row: { date: string; amount: number },
    slot: MatchScheduledTransactionDto,
  ): Promise<void> {
    await this.scheduled.post(
      userId,
      slot.scheduledTransactionId,
      { transactionDate: row.date, amount: row.amount },
      {
        expectedDueDate: slot.originalDate,
        matchedTransactionId: transactionId,
      },
    );
  }

  private async hold(
    userId: string,
    transactionId: string,
    accountId: string,
    slot: MatchScheduledTransactionDto,
  ): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      const schedule = await m.findOne(ScheduledTransaction, {
        where: { id: slot.scheduledTransactionId, userId },
        lock: { mode: "pessimistic_write" },
      });
      if (!schedule || ensureYMD(schedule.nextDueDate) !== slot.originalDate) {
        throw noLongerAMatch();
      }
      await lockMatchableTransaction(m, userId, transactionId, accountId);
      const claimed = returnedRows<{ id: string }>(
        await m.query(
          `INSERT INTO scheduled_transaction_postings
             (scheduled_transaction_id, original_due_date, posted_date,
              transaction_id, pending)
           SELECT $1, $2, t.transaction_date, t.id, true
             FROM transactions t WHERE t.id = $3
           ON CONFLICT (scheduled_transaction_id, original_due_date) DO NOTHING
           RETURNING id`,
          [slot.scheduledTransactionId, slot.originalDate, transactionId],
        ),
      );
      if (claimed.length === 0) throw noLongerAMatch();
    });
  }

  /** The bill's payee, category, tags and description; never its amount. */
  private async copyBillDetails(
    userId: string,
    transactionId: string,
    slot: MatchScheduledTransactionDto,
  ): Promise<void> {
    const schedule = await this.scheduled.findOne(
      userId,
      slot.scheduledTransactionId,
    );
    const override = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(ScheduledTransactionOverride).findOne({
        where: {
          scheduledTransactionId: slot.scheduledTransactionId,
          originalDate: slot.originalDate,
        },
      }),
    );
    const categoryId = override?.categoryId ?? schedule.categoryId;
    const description = override?.description ?? schedule.description;
    const payeeName = schedule.payeeName ?? schedule.payee?.name ?? null;
    const changes: UpdateTransactionDto = {
      ...(schedule.payeeId || payeeName
        ? {
            payeeId: schedule.payeeId ?? null,
            payeeName: payeeName ?? undefined,
          }
        : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(description ? { description } : {}),
      ...(schedule.tagIds?.length ? { tagIds: schedule.tagIds } : {}),
    } as UpdateTransactionDto;
    if (Object.keys(changes).length === 0) return;
    // No history entry: the recorder cannot run inside this transaction.
    await this.transactions.update(userId, transactionId, changes, {
      recordHistory: false,
    });
  }

  /** The occurrence this transaction holds, if any. */
  private async findHeld(
    userId: string,
    transactionId: string,
  ): Promise<HeldMatch | null> {
    const [row] = await withScopedDb(this.dataSource, async (m) =>
      returnedRows<HeldMatch>(
        await m.query(
          `SELECT s.name,
                  TO_CHAR(p.original_due_date, 'YYYY-MM-DD') AS "dueDate"
             FROM scheduled_transaction_postings p
             JOIN scheduled_transactions s ON s.id = p.scheduled_transaction_id
            WHERE p.pending AND p.transaction_id = $1 AND s.user_id = $2`,
          [transactionId, userId],
        ),
      ),
    );
    return row ?? null;
  }

  /** What the register shows beside each row: a suggestion, or a held match. */
  async suggest(
    userId: string,
    transactionIds: string[],
  ): Promise<Record<string, { match: MatchCandidate | null; held: boolean }>> {
    const result: Record<
      string,
      { match: MatchCandidate | null; held: boolean }
    > = {};
    if (transactionIds.length === 0) return result;
    for (const [id, found] of await this.resolveMany(userId, transactionIds)) {
      if (found.match) result[id] = { match: found.match, held: false };
    }
    const held = await withScopedDb(this.dataSource, async (m) =>
      returnedRows<{ id: string }>(
        await m.query(
          `SELECT p.transaction_id AS id
             FROM scheduled_transaction_postings p
             JOIN scheduled_transactions s ON s.id = p.scheduled_transaction_id
            WHERE p.pending AND s.user_id = $1
              AND p.transaction_id = ANY($2::uuid[])`,
          [userId, transactionIds],
        ),
      ),
    );
    for (const row of held ?? []) {
      result[row.id] = { match: null, held: true };
    }
    return result;
  }

  private async resolve(userId: string, transactionId: string) {
    return (
      (await this.resolveMany(userId, [transactionId])).get(transactionId) ??
      null
    );
  }

  /** Each matchable row's suggestion and choices, from one read of the bills. */
  private async resolveMany(userId: string, transactionIds: string[]) {
    const results = new Map<string, Resolved>();
    const rows = await withScopedDb(this.dataSource, async (m) =>
      returnedRows<Subject>(
        await m.query(
          `SELECT t.id, t.account_id, t.transaction_date::text AS date,
                  t.amount, t.currency_code, t.payee_id, t.payee_name, t.status
             FROM transactions t
            WHERE ${MATCHABLE_TRANSACTION_WHERE}`,
          [transactionIds, userId],
        ),
      ),
    );
    if (!rows?.length) return results;
    const latest = rows.map((row) => ensureYMD(row.date)).sort()[
      rows.length - 1
    ];
    const occurrences = (
      await this.scheduled.findEffectiveOccurrences(userId, {
        through: addDaysYMD(latest, MERGE_HORIZON_DAYS),
        maxPerSchedule: 1,
      })
    ).filter((o) => !o.isTransfer && o.amount !== null && o.amountComplete);
    const scheduleIds = occurrences.map((o) => o.scheduledTransactionId);
    const [heldSlots, schedules, places] = await withScopedDb(
      this.dataSource,
      async (m) =>
        [
          await loadHeldSlots(m, scheduleIds),
          scheduleIds.length === 0
            ? []
            : await m.getRepository(ScheduledTransaction).find({
                where: {
                  userId,
                  id: In(scheduleIds),
                  isActive: true,
                  isSplit: false,
                  isInvestment: false,
                },
                relations: ["payee"],
              }),
          await loadCurrencyPlaces(
            m,
            rows.map((row) => row.currency_code),
          ),
        ] as const,
    );
    const byId = new Map(schedules.map((s) => [s.id, s]));

    for (const row of rows) {
      const candidates = occurrences.flatMap((o): MatchCandidate[] => {
        const schedule = byId.get(o.scheduledTransactionId);
        if (
          !schedule ||
          heldSlots.has(o.scheduledTransactionId) ||
          o.accountId !== row.account_id ||
          o.currencyCode !== row.currency_code
        ) {
          return [];
        }
        return [
          {
            scheduledTransactionId: o.scheduledTransactionId,
            name: schedule.name,
            originalDate: o.originalDate,
            dueDate: o.dueDate,
            amount: Number(o.amount),
            currencyCode: o.currencyCode,
            payeeId: schedule.payeeId ?? null,
            payeeName: schedule.payeeName ?? schedule.payee?.name ?? null,
          },
        ];
      });
      const subject = {
        date: ensureYMD(row.date),
        amount: Number(row.amount),
        payeeId: row.payee_id,
        payeeName: row.payee_name,
      };
      results.set(row.id, {
        date: subject.date,
        amount: subject.amount,
        accountId: row.account_id,
        reconciled: row.status === TransactionStatus.RECONCILED,
        match: pickMatch(
          subject,
          candidates,
          moneyDecimalsForCode(places, row.currency_code),
        ),
        options: mergeOptions(subject, candidates),
      });
    }
    return results;
  }
}
