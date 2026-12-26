import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { CategoriesService } from "../categories/categories.service";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  defaultTaxDeductible,
  defaultTaxExcluded,
  SUPER_CATEGORY_NAMES,
} from "../categories/default-categories";
import { Category } from "../categories/entities/category.entity";
import { unhideCategory } from "../categories/hidden-category";
import { withScopedDb } from "../common/db/scoped-db";
import { tr } from "../i18n/translate";
import { Transaction } from "../transactions/entities/transaction.entity";
import { TransactionsService } from "../transactions/transactions.service";
import { SaveSuperTransactionDto } from "./dto/superannuation.dto";
import { SuperStatementService } from "./super-statement.service";
import {
  DEDUCTION_ROLES,
  roleField,
  SUPER_ROLES,
  SuperRole,
} from "./superannuation-summary";
import { SuperannuationService } from "./superannuation.service";

export interface SuperTransactionResult {
  transactionId: string;
}

const isDeduction = (role: SuperRole): boolean =>
  (DEDUCTION_ROLES as readonly SuperRole[]).includes(role);

const isRole = (type: string): type is SuperRole =>
  (SUPER_ROLES as readonly string[]).includes(type);

/**
 * Writes the rows of a super fund's own form (docs/specs/superannuation.md
 * 5g): the reader names the kind, and the server files it under the category
 * that marks it and gives the amount its sign.
 */
@Injectable()
export class SuperTransactionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
    private readonly categoriesService: CategoriesService,
    private readonly superannuation: SuperannuationService,
    private readonly statements: SuperStatementService,
  ) {}

  async create(
    userId: string,
    accountId: string,
    dto: SaveSuperTransactionDto,
  ): Promise<SuperTransactionResult> {
    const fund = await this.fundLedger(userId, accountId);
    const categoryId = await this.categoryFor(userId, accountId, dto);
    // One transaction, so an earnings row never exists without its option.
    let filedUnder: string | null = null;
    const row = await withScopedDb(this.dataSource, async (m) => {
      const optionId = await this.earningsOption(m, userId, fund.id, dto);
      const created = await this.transactionsService.create(
        userId,
        {
          accountId: fund.id,
          currencyCode: fund.currencyCode,
          transactionDate: dto.date,
          amount: signedAmount(dto),
          ...(categoryId && { categoryId }),
          ...(dto.description && { description: dto.description }),
        },
        // The category is what marks the kind, so the owner's rules leave it.
        { skipRules: true, recordHistory: false },
      );
      await this.fileUnderOption(m, userId, created.id, optionId);
      filedUnder = optionId;
      return created;
    });
    this.transactionsService.recordCreatedHistory(
      userId,
      row,
      ...(filedUnder ? [filedUnder] : []),
    );
    return { transactionId: row.id };
  }

  async update(
    userId: string,
    accountId: string,
    transactionId: string,
    dto: SaveSuperTransactionDto,
  ): Promise<SuperTransactionResult> {
    const fund = await this.fundLedger(userId, accountId);
    await withScopedDb(this.dataSource, (m) =>
      this.assertPlainRow(m, userId, fund.id, transactionId),
    );
    const categoryId = await this.categoryFor(userId, accountId, dto);
    await this.transactionsService.update(
      userId,
      transactionId,
      {
        transactionDate: dto.date,
        amount: signedAmount(dto),
        // An `other` row may have none; null clears the one it had.
        categoryId: (categoryId ?? null) as string | undefined,
        description: (dto.description || null) as string | undefined,
      },
      {
        alsoWrite: async (m) => {
          const optionId = await this.earningsOption(
            m,
            userId,
            fund.id,
            dto,
            transactionId,
          );
          // Another kind keeps its filing: only earnings rows read it, and
          // undoing the change of kind then finds it again.
          if (optionId) {
            await this.fileUnderOption(m, userId, transactionId, optionId);
          }
        },
      },
    );
    return { transactionId };
  }

  /**
   * Which investment option an earnings row is filed under. `null` for any
   * other kind, and for a fund without options.
   */
  private async earningsOption(
    m: EntityManager,
    userId: string,
    ledgerId: string,
    dto: SaveSuperTransactionDto,
    transactionId?: string,
  ): Promise<string | null> {
    if (dto.type !== "earnings") return null;
    const options: { id: string }[] = await m.query(
      `SELECT o.id FROM super_fund_options o
         JOIN superannuation_funds f ON f.id = o.fund_id
         JOIN accounts a ON a.id = f.account_id
        WHERE f.user_id = $1 AND o.kind = 'shared'
          AND (a.id = $2 OR a.linked_account_id = $2)`,
      [userId, ledgerId],
    );
    if (options.length === 0) return null;
    // An edit that names none keeps the option the row is filed under.
    let chosen = dto.optionId ?? null;
    if (!chosen && transactionId) {
      const filed: { option_id: string }[] = await m.query(
        `SELECT option_id FROM super_option_rows
          WHERE transaction_id = $1 AND user_id = $2`,
        [transactionId, userId],
      );
      chosen = filed[0]?.option_id ?? null;
    }
    if (!options.some((o) => o.id === chosen)) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.earningsNeedOption",
          "Choose which investment option these earnings belong to.",
        ),
      );
    }
    return chosen;
  }

  private async fileUnderOption(
    m: EntityManager,
    userId: string,
    transactionId: string,
    optionId: string | null,
  ): Promise<void> {
    await m.query(
      `DELETE FROM super_option_rows WHERE transaction_id = $1 AND user_id = $2`,
      [transactionId, userId],
    );
    if (!optionId) return;
    await m.query(
      `INSERT INTO super_option_rows (user_id, transaction_id, option_id)
       VALUES ($1, $2, $3)`,
      [userId, transactionId, optionId],
    );
  }

  /**
   * The account the fund's money sits in, either half given. `listFunds` says
   * what a fund is, so one recognised by its securities counts too.
   */
  private async fundLedger(
    userId: string,
    accountId: string,
  ): Promise<{ id: string; currencyCode: string }> {
    const fund = (await this.superannuation.listFunds(userId)).find(
      (f) => f.accountId === accountId || f.linkedAccountId === accountId,
    );
    if (!fund) {
      throw new NotFoundException(
        tr(
          "errors.superannuation.fundNotFound",
          "That account is not a superannuation fund",
        ),
      );
    }
    return {
      id: fund.linkedAccountId ?? fund.accountId,
      currencyCode: fund.currencyCode,
    };
  }

  /**
   * The row is the fund's own and has no second side. A transfer, a split and
   * a trade's cash leg have parts this form does not show.
   */
  private async assertPlainRow(
    m: EntityManager,
    userId: string,
    ledgerId: string,
    transactionId: string,
  ): Promise<void> {
    const row = await m.getRepository(Transaction).findOne({
      where: { id: transactionId, userId, accountId: ledgerId },
    });
    if (!row) {
      throw new NotFoundException(
        tr(
          "errors.superannuation.transactionNotFound",
          "That transaction is not in this superannuation fund",
        ),
      );
    }
    // includes VOID: a voided trade still owns its cash row.
    const trades: unknown[] = await m.query(
      `SELECT 1 FROM investment_transactions it
        WHERE it.user_id = $1 AND it.transaction_id = $2 LIMIT 1`,
      [userId, transactionId],
    );
    if (row.isTransfer || row.isSplit || trades.length > 0) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.transactionNotPlain",
          "A transfer, a split or an investment's cash row cannot be changed here. Use the full transaction form.",
        ),
      );
    }
  }

  private async categoryFor(
    userId: string,
    accountId: string,
    dto: SaveSuperTransactionDto,
  ): Promise<string | null> {
    if (dto.type === "earnings") {
      return this.statements.adoptEarnings(userId, accountId);
    }
    if (!isRole(dto.type)) return dto.categoryId ?? null;

    const settings = await this.superannuation.getSettings(userId);
    const chosen = settings[roleField(dto.type)];
    if (chosen) {
      // Before the first save this is only the category of the default name;
      // saved, a later rename cannot change what marks the type.
      if (!settings.saved) {
        await this.superannuation.adoptRoleCategory(userId, dto.type, chosen);
      }
      return chosen;
    }
    // The name the settings also look for, so it is not translated.
    const name = SUPER_CATEGORY_NAMES[dto.type];
    const existing = await withScopedDb(this.dataSource, async (m) => {
      const found = await m
        .getRepository(Category)
        .findOne({ where: { userId, name } });
      // A row is about to be filed under it, so it is back in use.
      if (found?.isHidden) await unhideCategory(m, userId, found.id);
      return found;
    });
    const type = DEFAULT_EXPENSE_CATEGORIES.some((c) => c.name === name)
      ? "expense"
      : "income";
    const id =
      existing?.id ??
      (
        await this.categoriesService.create(userId, {
          name,
          type,
          taxExcluded: defaultTaxExcluded(type, name),
          taxDeductible: defaultTaxDeductible(type, name),
        })
      ).id;
    await this.superannuation.adoptRoleCategory(userId, dto.type, id);
    return id;
  }
}

/** Contributions and earnings come in; what the fund deducts goes out. */
function signedAmount(dto: SaveSuperTransactionDto): number {
  const out =
    dto.type === "other"
      ? dto.direction === "out"
      : isRole(dto.type) && isDeduction(dto.type);
  return out ? -dto.amount : dto.amount;
}
