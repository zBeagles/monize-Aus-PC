import { moneyDecimalsForCode } from "../common/currency-places.util";
import { loadCurrencyPlaces } from "../common/currency-places.util";
import { Injectable } from "@nestjs/common";
import { DataSource, In } from "typeorm";
import { addDaysYMD } from "../common/date-utils";
import { returnedRows } from "../common/db/query-result";
import { withScopedDb } from "../common/db/scoped-db";
import { ensureYMD } from "../common/recurrence";
import { ScheduledTransaction } from "./entities/scheduled-transaction.entity";
import { MatchScheduledTransactionDto } from "./dto/match-scheduled-transaction.dto";
import {
  MATCHABLE_TRANSACTION_WHERE,
  noLongerAMatch,
} from "./matchable-transaction";
import {
  MERGE_HORIZON_DAYS,
  MatchCandidate,
  mergeOptions,
  pickMatch,
} from "./scheduled-transaction-match";
import { ScheduledTransactionsService } from "./scheduled-transactions.service";

interface Subject {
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
  ) {}

  async findMatch(
    userId: string,
    transactionId: string,
  ): Promise<{ match: MatchCandidate | null; options: MatchCandidate[] }> {
    const found = await this.resolve(userId, transactionId);
    return { match: found?.match ?? null, options: found?.options ?? [] };
  }

  /** Records the occurrence only if it can still take this transaction. */
  async match(
    userId: string,
    transactionId: string,
    expected: MatchScheduledTransactionDto,
  ): Promise<void> {
    const found = await this.resolve(userId, transactionId);
    const stillOffered = found?.options.some(
      (o) =>
        o.scheduledTransactionId === expected.scheduledTransactionId &&
        o.originalDate === expected.originalDate,
    );
    if (!found || !stillOffered) throw noLongerAMatch();
    await this.scheduled.post(
      userId,
      expected.scheduledTransactionId,
      { transactionDate: found.date, amount: found.amount },
      {
        expectedDueDate: expected.originalDate,
        matchedTransactionId: transactionId,
      },
    );
  }

  private async resolve(userId: string, transactionId: string) {
    const [row] = await withScopedDb(this.dataSource, async (m) =>
      returnedRows<Subject>(
        await m.query(
          `SELECT t.account_id, t.transaction_date::text AS date, t.amount,
                  t.currency_code, t.payee_id, t.payee_name
             FROM transactions t
            WHERE ${MATCHABLE_TRANSACTION_WHERE}`,
          [transactionId, userId],
        ),
      ),
    );
    if (!row) return null;
    const date = ensureYMD(row.date);
    const amount = Number(row.amount);

    const occurrences = (
      await this.scheduled.findEffectiveOccurrences(userId, {
        through: addDaysYMD(date, MERGE_HORIZON_DAYS),
        maxPerSchedule: 1,
      })
    ).filter(
      (o) =>
        o.accountId === row.account_id &&
        !o.isTransfer &&
        o.amount !== null &&
        o.amountComplete &&
        o.currencyCode === row.currency_code,
    );
    if (occurrences.length === 0)
      return { date, amount, match: null, options: [] };

    const schedules = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(ScheduledTransaction).find({
        where: {
          userId,
          id: In(occurrences.map((o) => o.scheduledTransactionId)),
          isActive: true,
          isSplit: false,
          isInvestment: false,
        },
        relations: ["payee"],
      }),
    );
    const byId = new Map(schedules.map((s) => [s.id, s]));
    const candidates = occurrences.flatMap((o): MatchCandidate[] => {
      const schedule = byId.get(o.scheduledTransactionId);
      if (!schedule) return [];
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
      date,
      amount,
      payeeId: row.payee_id,
      payeeName: row.payee_name,
    };
    const match = pickMatch(
      subject,
      candidates,
      moneyDecimalsForCode(
        await withScopedDb(this.dataSource, (m) =>
          loadCurrencyPlaces(m, [row.currency_code]),
        ),
        row.currency_code,
      ),
    );
    return { date, amount, match, options: mergeOptions(subject, candidates) };
  }
}
