import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { categoryFits, fitCategory } from "../categories/category-fit";
import { Category } from "../categories/entities/category.entity";
import {
  lockCategoryOwnerShared,
  lockTransactionRows,
} from "../common/db/locks";
import { returnedRows } from "../common/db/query-result";
import { withScopedDb } from "../common/db/scoped-db";
import { tr } from "../i18n/translate";
import { NetWorthService } from "../net-worth/net-worth.service";
import { TransactionTag } from "../tags/entities/transaction-tag.entity";
import { TagsService } from "../tags/tags.service";
import { TransactionSplit } from "./entities/transaction-split.entity";
import { Transaction } from "./entities/transaction.entity";
import { assertReconciledRowsMutable } from "./reconciled-lock.util";
import { TransactionConversionService } from "./transaction-conversion.service";
import { TransactionsService } from "./transactions.service";
import { isInvestmentCashLeg } from "./void-status-transition.util";

/** How many calendar days apart, either side, a pair's two dates may be. */
export const TRANSFER_MATCH_WINDOW_DAYS = 3;
/** The most suggestions one answer carries. */
export const TRANSFER_MATCH_LIMIT = 50;
const CANDIDATE_ROW_LIMIT = 500;

export interface TransferMatchSide {
  id: string;
  accountId: string;
  accountName: string;
  transactionDate: string;
  amount: number;
  currencyCode: string;
  payeeName: string | null;
}

export interface TransferMatch {
  from: TransferMatchSide;
  to: TransferMatchSide;
}

export interface FindTransferMatchesFilter {
  /** Only pairs that include this transaction. */
  transactionId?: string;
  /** With `transactionId`, only pairs whose other side is in this account. */
  otherAccountId?: string;
}

/**
 * The rows a pair can be built from: a plain, single-account row with money on
 * it that nothing else owns (a transfer, a split, a split child, a trade's cash
 * leg or a foreign-currency entry is already something else). A VOID row moved
 * nothing and a RECONCILED one is settled against a statement: neither is
 * offered or linked.
 */
const eligible = (alias: string): string => `
  COALESCE(${alias}.is_transfer, false) = false
  AND ${alias}.linked_transaction_id IS NULL
  AND ${alias}.parent_transaction_id IS NULL
  AND COALESCE(${alias}.is_split, false) = false
  AND ${alias}.original_amount IS NULL
  AND (${alias}.status IS NULL OR ${alias}.status NOT IN ('VOID', 'RECONCILED'))
  AND ${alias}.amount <> 0
  -- includes VOID: records read -- a trade's cash leg is the trade's.
  AND NOT EXISTS (
        SELECT 1 FROM investment_transactions it
         WHERE it.transaction_id = ${alias}.id)`;

interface PairRow {
  from_id: string;
  from_account_id: string;
  from_account_name: string;
  from_date: string;
  from_amount: string;
  from_payee: string | null;
  to_id: string;
  to_account_id: string;
  to_account_name: string;
  to_date: string;
  to_amount: string;
  to_payee: string | null;
  currency_code: string;
}

/**
 * Suggests two existing rows that look like the two sides of one transfer
 * (imported separately into each account), and links a pair the user confirms
 * (spec `docs/specs/transfer-matching.md`). Linking changes no amount, so no
 * account balance moves.
 */
@Injectable()
export class TransferMatchService {
  constructor(
    private dataSource: DataSource,
    private transactionsService: TransactionsService,
    private tagsService: TagsService,
    private conversionService: TransactionConversionService,
    @Inject(forwardRef(() => NetWorthService))
    private netWorthService: NetWorthService,
  ) {}

  async findMatches(
    userId: string,
    filter: FindTransferMatchesFilter = {},
  ): Promise<TransferMatch[]> {
    const rows = await withScopedDb(this.dataSource, async (m) =>
      returnedRows<PairRow>(
        await m.query(
          `SELECT o.id AS from_id, o.account_id AS from_account_id,
                  oa.name AS from_account_name,
                  TO_CHAR(o.transaction_date, 'YYYY-MM-DD') AS from_date,
                  o.amount::text AS from_amount,
                  o.payee_name AS from_payee,
                  i.id AS to_id, i.account_id AS to_account_id,
                  ia.name AS to_account_name,
                  TO_CHAR(i.transaction_date, 'YYYY-MM-DD') AS to_date,
                  i.amount::text AS to_amount,
                  i.payee_name AS to_payee,
                  o.currency_code
             FROM transactions o
             JOIN transactions i
               ON i.user_id = o.user_id
              AND i.amount = -o.amount
              AND i.account_id <> o.account_id
              AND i.currency_code = o.currency_code
              AND i.transaction_date
                  BETWEEN o.transaction_date - $2::int
                      AND o.transaction_date + $2::int
             JOIN accounts oa ON oa.id = o.account_id
             JOIN accounts ia ON ia.id = i.account_id
            WHERE o.user_id = $1
              AND o.amount < 0
              AND ${eligible("o")}
              AND ${eligible("i")}
              AND ($3::uuid IS NULL OR o.id = $3 OR i.id = $3)
              AND ($4::uuid IS NULL
                   OR (o.id = $3 AND i.account_id = $4)
                   OR (i.id = $3 AND o.account_id = $4))
            ORDER BY ABS(i.transaction_date - o.transaction_date),
                     o.transaction_date DESC, o.id, i.id
            LIMIT $5`,
          [
            userId,
            TRANSFER_MATCH_WINDOW_DAYS,
            filter.transactionId ?? null,
            filter.transactionId ? (filter.otherAccountId ?? null) : null,
            CANDIDATE_ROW_LIMIT,
          ],
        ),
      ),
    );

    // One to one, closest dates first: a row is offered in one pair only.
    const taken = new Set<string>();
    const matches: TransferMatch[] = [];
    for (const row of rows) {
      if (matches.length >= TRANSFER_MATCH_LIMIT) break;
      if (taken.has(row.from_id) || taken.has(row.to_id)) continue;
      taken.add(row.from_id).add(row.to_id);
      matches.push({
        from: {
          id: row.from_id,
          accountId: row.from_account_id,
          accountName: row.from_account_name,
          transactionDate: row.from_date,
          amount: Number(row.from_amount),
          currencyCode: row.currency_code,
          payeeName: row.from_payee,
        },
        to: {
          id: row.to_id,
          accountId: row.to_account_id,
          accountName: row.to_account_name,
          transactionDate: row.to_date,
          amount: Number(row.to_amount),
          currencyCode: row.currency_code,
          payeeName: row.to_payee,
        },
      });
    }
    return matches;
  }

  /**
   * Make two existing rows the legs of one transfer. Every condition is judged
   * again under the row locks, so a pair that changed since it was suggested is
   * refused with nothing written. Both legs take one category, the outgoing
   * row's or else the incoming one's (INV-CATEGORY-002), and share their tags.
   */
  async linkPair(
    userId: string,
    fromTransactionId: string,
    toTransactionId: string,
  ): Promise<{ fromTransaction: Transaction; toTransaction: Transaction }> {
    if (fromTransactionId === toTransactionId) throw notAPair();
    const before = await this.transactionsService.findOne(
      userId,
      fromTransactionId,
    );
    const beforeSnapshot = this.transactionsService.snapshotTransaction(before);

    const accountIds = await withScopedDb(this.dataSource, async (m) => {
      const ids = [fromTransactionId, toTransactionId];
      const locked = await lockTransactionRows(m, ids, userId);
      if (locked.size !== 2) throw notAPair();
      await assertReconciledRowsMutable(m, userId, [...locked.values()]);
      await this.assertStillPairable(m, userId, ids);

      const repo = m.getRepository(Transaction);
      const from = await repo.findOne({
        where: { id: fromTransactionId, userId },
      });
      const to = await repo.findOne({
        where: { id: toTransactionId, userId },
      });
      if (!from || !to) throw notAPair();
      const categoryId = from.categoryId ?? to.categoryId ?? null;
      await fitCategory(m, userId, categoryId, "transfer");

      for (const [leg, other] of [
        [from, to],
        [to, from],
      ]) {
        await repo.update(
          { id: leg.id, userId },
          {
            isTransfer: true,
            linkedTransactionId: other.id,
            exchangeRate: 1,
            categoryId,
          },
        );
      }

      const tags = await m.find(TransactionTag, {
        where: [{ transactionId: from.id }, { transactionId: to.id }],
      });
      if (tags.length > 0) {
        await this.tagsService.addTransactionTags(m, userId, ids, [
          ...new Set(tags.map((tag) => tag.tagId)),
        ]);
      }
      return [from.accountId, to.accountId];
    });

    for (const accountId of accountIds) {
      this.netWorthService.triggerDebouncedRecalc(accountId, userId);
    }
    const fromTransaction = await this.transactionsService.findOne(
      userId,
      fromTransactionId,
    );
    const toTransaction = await this.transactionsService.findOne(
      userId,
      toTransactionId,
    );
    // Recorded as a conversion, which the undo path refuses.
    this.conversionService.recordConversion(
      userId,
      beforeSnapshot,
      fromTransaction,
      "convertedToTransfer",
    );
    return { fromTransaction, toTransaction };
  }

  /**
   * Make the two legs of a transfer two ordinary transactions again, keeping
   * both: the way back from a link that was wrong. No amount changes, so no
   * balance moves. A Transfer-type category is cleared, since an ordinary row
   * cannot hold one (INV-CATEGORY-001).
   */
  async unlink(userId: string, transactionId: string): Promise<void> {
    const before = await this.transactionsService.findOne(
      userId,
      transactionId,
    );
    const otherId = before.linkedTransactionId;
    if (!before.isTransfer || !otherId) throw notUnlinkable();
    const beforeSnapshot = this.transactionsService.snapshotTransaction(before);

    const accountIds = await withScopedDb(this.dataSource, async (m) => {
      await lockCategoryOwnerShared(m, userId);
      const ids = [transactionId, otherId];
      const locked = await lockTransactionRows(m, ids, userId);
      // A counterpart owned by somebody else is not found, and is refused.
      if (locked.size !== 2) throw notUnlinkable();
      await assertReconciledRowsMutable(m, userId, [...locked.values()]);

      const repo = m.getRepository(Transaction);
      const legs: Transaction[] = [];
      for (const id of ids) {
        const leg = await repo.findOne({ where: { id, userId } });
        const other = ids.find((candidate) => candidate !== id);
        if (
          !leg ||
          !leg.isTransfer ||
          leg.linkedTransactionId !== other ||
          leg.isSplit ||
          leg.amountIsProvisional ||
          (await isInvestmentCashLeg(m, id)) ||
          (await m
            .getRepository(TransactionSplit)
            .findOne({ where: { linkedTransactionId: id } }))
        ) {
          throw notUnlinkable();
        }
        legs.push(leg);
      }

      for (const leg of legs) {
        const category = leg.categoryId
          ? await m
              .getRepository(Category)
              .findOne({ where: { id: leg.categoryId, userId } })
          : null;
        await repo.update(
          { id: leg.id, userId },
          {
            isTransfer: false,
            linkedTransactionId: null,
            exchangeRate: 1,
            ...(category && !categoryFits(category, "category")
              ? { categoryId: null }
              : {}),
          },
        );
      }
      return legs.map((leg) => leg.accountId);
    });

    for (const accountId of accountIds) {
      this.netWorthService.triggerDebouncedRecalc(accountId, userId);
    }
    this.conversionService.recordConversion(
      userId,
      beforeSnapshot,
      await this.transactionsService.findOne(userId, transactionId),
      "convertedToTransaction",
    );
  }

  private async assertStillPairable(
    m: EntityManager,
    userId: string,
    ids: string[],
  ): Promise<void> {
    const found = returnedRows<{ id: string }>(
      await m.query(
        `SELECT o.id
           FROM transactions o
           JOIN transactions i
             ON i.id = $3 AND i.user_id = o.user_id
            AND i.amount = -o.amount
            AND i.account_id <> o.account_id
            AND i.currency_code = o.currency_code
            AND ABS(i.transaction_date - o.transaction_date) <= $4::int
          WHERE o.id = $2 AND o.user_id = $1 AND o.amount < 0
            AND ${eligible("o")}
            AND ${eligible("i")}`,
        [userId, ids[0], ids[1], TRANSFER_MATCH_WINDOW_DAYS],
      ),
    );
    if (found.length !== 1) throw notAPair();
  }
}

function notUnlinkable(): BadRequestException {
  return new BadRequestException(
    tr(
      "errors.transactions.transferNotUnlinkable",
      "This transfer cannot be unlinked. Only a plain transfer between two of your own accounts can be.",
    ),
  );
}

function notAPair(): BadRequestException {
  return new BadRequestException(
    tr(
      "errors.transactions.transferMatchStale",
      "These two transactions can no longer be linked as a transfer. Reload and check them again.",
    ),
  );
}
