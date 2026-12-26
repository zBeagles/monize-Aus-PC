import { createSuperCategory } from "./super-default-category";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { Account } from "../accounts/entities/account.entity";
import { CategoriesService } from "../categories/categories.service";
import { unhideCategory } from "../categories/hidden-category";
import { Category } from "../categories/entities/category.entity";
import { Currency } from "../currencies/entities/currency.entity";
import { todayYMD } from "../common/date-utils";
import {
  lockAccountsForBalanceWrite,
  lockCategoryOwnerShared,
} from "../common/db/locks";
import { withScopedDb } from "../common/db/scoped-db";
import { LEDGER_MOVEMENT_PREDICATE } from "../common/ledger-balance.sql";
import { moneyDecimalsFor, roundMoney } from "../common/round.util";
import { tr } from "../i18n/translate";
import { Transaction } from "../transactions/entities/transaction.entity";
import { TransactionsService } from "../transactions/transactions.service";
import { RecordSuperBalanceDto } from "./dto/superannuation.dto";
import {
  assertNoInvestmentTransactions,
  SUPER_EARNINGS_CATEGORY,
} from "./super-balance.queries";

export interface SuperStatementResult {
  /** The earnings written; zero when the balance already matched. */
  earnings: number;
  transactionId: string | null;
}

/**
 * Records the balance a fund states for a balance-tracked investment
 * (docs/specs/superannuation.md 5c): the difference from the ledger is one
 * earnings row.
 */
@Injectable()
export class SuperStatementService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
    private readonly categoriesService: CategoriesService,
  ) {}

  async recordBalance(
    userId: string,
    accountId: string,
    dto: RecordSuperBalanceDto,
  ): Promise<SuperStatementResult> {
    if (dto.date > todayYMD()) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.futureStatement",
          "A statement date cannot be in the future",
        ),
      );
    }
    const { account: accountRow, categoryId } = await this.resolveEarnings(
      userId,
      accountId,
    );

    // Everything below joins this one transaction, the row's create included,
    // so the balance it was computed from cannot move before it commits.
    const written = await withScopedDb(this.dataSource, async (m) => {
      // Category-owner lock before any row lock (common/db/locks.ts).
      await lockCategoryOwnerShared(m, userId);
      await lockAccountsForBalanceWrite(m, [accountRow.id], userId);
      const optioned: unknown[] = await m.query(
        `SELECT 1 FROM super_fund_options o
           JOIN superannuation_funds f ON f.id = o.fund_id
           JOIN accounts a ON a.id = f.account_id
          WHERE f.user_id = $1 AND o.kind = 'shared'
            AND (a.id = $2 OR a.linked_account_id = $2) LIMIT 1`,
        [userId, accountRow.id],
      );
      if (optioned.length > 0) {
        throw new BadRequestException(
          tr(
            "errors.superannuation.statementPerOption",
            "This fund has investment options. Record the balance of each option instead.",
          ),
        );
      }
      // Re-checked under the lock: a trade may have committed since.
      await assertNoInvestmentTransactions(m, userId, accountId);
      if (accountRow.assetCategoryId !== categoryId) {
        await m
          .getRepository(Account)
          .update(
            { id: accountRow.id, userId },
            { assetCategoryId: categoryId },
          );
      }
      return this.writeEarnings(m, userId, accountRow, categoryId, dto);
    });
    // Undo entry after the commit (see CreateTransactionOptions.recordHistory).
    if (written.transaction) {
      this.transactionsService.recordCreatedHistory(
        userId,
        written.transaction,
      );
    }
    return {
      earnings: written.earnings,
      transactionId: written.transaction?.id ?? null,
    };
  }

  /**
   * The account a balance-tracked investment's money sits in and the category
   * its earnings are filed under, created when there is none. Resolved before
   * a write's transaction: creating a category records its own history, which
   * must not run inside a caller's transaction.
   */
  async resolveEarnings(
    userId: string,
    accountId: string,
  ): Promise<{ account: Account; categoryId: string }> {
    const found = await withScopedDb(this.dataSource, async (m) => {
      const account = await this.balanceAccount(m, userId, accountId);
      return { account, known: await this.knownCategory(m, userId, account) };
    });
    const categoryId =
      found.known ??
      (
        await createSuperCategory(
          this.categoriesService,
          this.dataSource,
          userId,
          tr(
            "common.superannuation.earningsCategoryName",
            SUPER_EARNINGS_CATEGORY,
          ),
          "income",
        )
      ).id;
    return { account: found.account, categoryId };
  }

  /** `resolveEarnings`, with the category set as the account's own. */
  async adoptEarnings(userId: string, accountId: string): Promise<string> {
    const { account, categoryId } = await this.resolveEarnings(
      userId,
      accountId,
    );
    if (account.assetCategoryId !== categoryId) {
      await withScopedDb(this.dataSource, (m) =>
        m
          .getRepository(Account)
          .update({ id: account.id, userId }, { assetCategoryId: categoryId }),
      );
    }
    return categoryId;
  }

  private async writeEarnings(
    m: EntityManager,
    userId: string,
    account: Account,
    categoryId: string,
    dto: RecordSuperBalanceDto,
  ): Promise<{ earnings: number; transaction: Transaction | null }> {
    const later: unknown[] = await m.query(
      `SELECT 1 FROM transactions t
        WHERE t.user_id = $1 AND t.account_id = $2 AND t.category_id = $3
          AND t.transaction_date > $4 AND ${LEDGER_MOVEMENT_PREDICATE}
        LIMIT 1`,
      [userId, account.id, categoryId, dto.date],
    );
    if (later.length > 0) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.laterStatement",
          "A later statement is already recorded. Delete its earnings transaction first, then enter the statements oldest first.",
        ),
      );
    }

    const [{ balance }]: { balance: string }[] = await m.query(
      `SELECT (COALESCE(a.opening_balance, 0) + COALESCE(SUM(t.amount), 0))::text AS balance
         FROM accounts a
         LEFT JOIN transactions t ON t.account_id = a.id
          AND ${LEDGER_MOVEMENT_PREDICATE}
          AND t.transaction_date <= $2
        WHERE a.id = $1
        GROUP BY a.opening_balance`,
      [account.id, dto.date],
    );
    // With nothing recorded, the whole balance would be booked as earnings.
    if (Number(balance) === 0 && dto.balance !== 0) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.noOpeningBalance",
          "Nothing is recorded in this account yet, so the whole balance would count as earnings. Set the account's opening balance to what the investment held before your first transaction, then enter the statement.",
        ),
      );
    }
    const currency = await m
      .getRepository(Currency)
      .findOne({ where: { code: account.currencyCode } });
    const places = moneyDecimalsFor(currency?.decimalPlaces ?? null);
    const earnings = roundMoney(dto.balance - Number(balance), places);
    if (earnings === 0) return { earnings: 0, transaction: null };

    const transaction = await this.transactionsService.create(
      userId,
      {
        accountId: account.id,
        transactionDate: dto.date,
        amount: earnings,
        currencyCode: account.currencyCode,
        categoryId,
        description: tr(
          "common.superannuation.statementDescription",
          "Investment earnings to the statement balance",
        ),
      },
      // The category is what marks the row as earnings.
      { skipRules: true, recordHistory: false },
    );
    return { earnings, transaction };
  }

  /** The account the investment's money sits in; refuses anything else. */
  private async balanceAccount(
    m: EntityManager,
    userId: string,
    accountId: string,
  ): Promise<Account> {
    const rows: { account_id: string; tracking_method: string }[] =
      await m.query(
        `SELECT COALESCE(a.linked_account_id, a.id) AS account_id, f.tracking_method
           FROM superannuation_funds f
           JOIN accounts a ON a.id = f.account_id
          WHERE f.user_id = $1 AND (a.id = $2 OR a.linked_account_id = $2)`,
        [userId, accountId],
      );
    if (rows.length === 0) {
      throw new NotFoundException(
        tr(
          "errors.superannuation.fundNotFound",
          "That account is not a superannuation fund",
        ),
      );
    }
    if (rows[0].tracking_method !== "balance") {
      throw new BadRequestException(
        tr(
          "errors.superannuation.notBalanceTracked",
          "This investment is tracked by units. Switch it to balance tracking first.",
        ),
      );
    }
    await assertNoInvestmentTransactions(m, userId, accountId);
    const account = await m
      .getRepository(Account)
      .findOne({ where: { id: rows[0].account_id, userId } });
    if (!account) {
      throw new NotFoundException(
        tr(
          "errors.accounts.accountWithIdNotFound",
          `Account with ID ${accountId} not found`,
          { id: accountId },
        ),
      );
    }
    return account;
  }

  /**
   * The account's earnings category, else the one another fund already uses,
   * else one by name; `null` when a new one is needed.
   */
  private async knownCategory(
    m: EntityManager,
    userId: string,
    account: Account,
  ): Promise<string | null> {
    if (account.assetCategoryId) return account.assetCategoryId;
    const used: { id: string }[] = await m.query(
      `SELECT acc.asset_category_id AS id
         FROM superannuation_funds f
         JOIN accounts a ON a.id = f.account_id
         JOIN accounts acc ON acc.id = COALESCE(a.linked_account_id, a.id)
        WHERE f.user_id = $1 AND acc.asset_category_id IS NOT NULL
        ORDER BY f.created_at, f.id
        LIMIT 1`,
      [userId],
    );
    if (used[0]) return used[0].id;
    const name = tr(
      "common.superannuation.earningsCategoryName",
      SUPER_EARNINGS_CATEGORY,
    );
    const existing = await m
      .getRepository(Category)
      .findOne({ where: { userId, name } });
    // Returns are about to be filed under it, so it is back in use.
    if (existing?.isHidden) await unhideCategory(m, userId, existing.id);
    return existing?.id ?? null;
  }
}
