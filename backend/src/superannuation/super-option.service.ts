import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { todayYMD } from "../common/date-utils";
import {
  lockAccountsForBalanceWrite,
  lockCategoryOwnerShared,
} from "../common/db/locks";
import { withScopedDb } from "../common/db/scoped-db";
import { roundMoney, toScaledUnits } from "../common/round.util";
import { SecurityPriceService } from "../securities/security-price.service";
import { tr } from "../i18n/translate";
import { TransactionsService } from "../transactions/transactions.service";
import {
  AddSuperOptionDto,
  CreateSuperSwitchDto,
  RecordSuperBalanceDto,
  SetSuperSplitDto,
} from "./dto/superannuation.dto";
import {
  findOptionFund,
  readLedgerInput,
  readOptions,
  readSplits,
  readSwitches,
  SuperOptionFund,
  SuperOptionSplitView,
  SuperOptionSwitchView,
  SuperOptionView,
} from "./super-option.queries";
import {
  replaySuperOptions,
  SuperOptionInconsistency,
  SuperOptionLedgerInput,
} from "./super-option-ledger";
import {
  SuperStatementResult,
  SuperStatementService,
} from "./super-statement.service";

export interface SuperOptionsResponse {
  options: (SuperOptionView & {
    /** `null` while a replay cannot be trusted, and for a `value` option. */
    balance: number | null;
    cost: number | null;
  })[];
  splits: SuperOptionSplitView[];
  switches: SuperOptionSwitchView[];
  beforeSwitching: number | null;
  inconsistent: SuperOptionInconsistency | null;
}

const refuse = (key: string, fallback: string) =>
  new BadRequestException(tr(`errors.superannuation.${key}`, fallback));

/**
 * A fund's investment options (docs/specs/super-fund-options.md section 4).
 * Every refusal is checked in the writing transaction under the ledger
 * account's balance lock.
 */
@Injectable()
export class SuperOptionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
    private readonly statements: SuperStatementService,
    private readonly prices: SecurityPriceService,
  ) {}

  async list(userId: string, accountId: string): Promise<SuperOptionsResponse> {
    return withScopedDb(this.dataSource, async (m) =>
      this.read(m, userId, await this.fund(m, userId, accountId)),
    );
  }

  async addOption(
    userId: string,
    accountId: string,
    dto: AddSuperOptionDto,
  ): Promise<SuperOptionsResponse> {
    return this.locked(userId, accountId, async (m, fund) => {
      const securities: { security_type: string | null }[] = await m.query(
        `SELECT security_type FROM securities WHERE id = $1 AND user_id = $2`,
        [dto.securityId, userId],
      );
      if (securities.length === 0) {
        throw new NotFoundException(
          tr("errors.superannuation.securityNotFound", "Security not found"),
        );
      }
      if (securities[0].security_type !== "SUPER_FUND") {
        throw refuse(
          "optionNotSuperFund",
          "Only a Super Fund security can be an investment option.",
        );
      }
      const used: unknown[] = await m.query(
        `SELECT 1 FROM super_fund_options WHERE security_id = $1`,
        [dto.securityId],
      );
      if (used.length > 0) {
        throw refuse(
          "optionUsed",
          "That security is already an investment option.",
        );
      }
      // includes VOID: a voided trade still ties the security to a unit history.
      const [held]: { quantity: string | null; trades: boolean }[] =
        await m.query(
          `SELECT
             (SELECT SUM(h.quantity) FROM holdings h
               WHERE h.security_id = $1)::text AS quantity,
             EXISTS (SELECT 1 FROM investment_transactions
                      WHERE security_id = $1 AND user_id = $2) AS trades`,
          [dto.securityId, userId],
        );
      let kind: "shared" | "value" = "shared";
      if (fund.trackingMethod === "units") {
        // A statement value beside unit holdings: one unit at the stated amount.
        const inFund: { quantity: string }[] = await m.query(
          `SELECT h.quantity::text FROM holdings h
             JOIN superannuation_funds f ON f.account_id = h.account_id
            WHERE f.id = $1 AND h.security_id = $2`,
          [fund.fundId, dto.securityId],
        );
        if (inFund.length !== 1 || Number(inFund[0].quantity) !== 1) {
          throw refuse(
            "optionNotOneUnit",
            "In a fund tracked by units, a statement value is a holding of exactly one unit of its security.",
          );
        }
        kind = "value";
      } else if (held.trades || Number(held.quantity ?? 0) !== 0) {
        throw refuse(
          "optionHeld",
          "That security has holdings or investment transactions, so it cannot be an option held by balance.",
        );
      }
      await m.query(
        `INSERT INTO super_fund_options (user_id, fund_id, security_id, position, kind)
         SELECT $1, $2, $3, COALESCE(MAX(position), 0) + 1, $4
           FROM super_fund_options WHERE fund_id = $2`,
        [userId, fund.fundId, dto.securityId, kind],
      );
    });
  }

  async removeOption(
    userId: string,
    accountId: string,
    optionId: string,
  ): Promise<SuperOptionsResponse> {
    return this.locked(userId, accountId, async (m, fund) => {
      const option = await this.option(m, userId, fund, optionId);
      const [used]: { used: boolean; first: boolean }[] = await m.query(
        `SELECT
           EXISTS (SELECT 1 FROM super_option_rows WHERE option_id = $1)
           OR EXISTS (SELECT 1 FROM super_option_splits WHERE option_id = $1)
           OR EXISTS (SELECT 1 FROM super_option_switches
                       WHERE from_option_id = $1 OR to_option_id = $1) AS used,
           (SELECT MIN(position) FROM super_fund_options
             WHERE fund_id = $2 AND kind = 'shared') = $3
           AND (SELECT COUNT(*) FROM super_fund_options
                 WHERE fund_id = $2 AND kind = 'shared') > 1 AS first`,
        [optionId, fund.fundId, option.position],
      );
      if (used.used || (option.kind === "shared" && used.first)) {
        throw refuse(
          "optionInUse",
          "That option holds money or history, so it cannot be removed.",
        );
      }
      await m.query(
        `DELETE FROM super_fund_options WHERE id = $1 AND user_id = $2`,
        [optionId, userId],
      );
    });
  }

  async setSplit(
    userId: string,
    accountId: string,
    dto: SetSuperSplitDto,
  ): Promise<SuperOptionsResponse> {
    return this.locked(userId, accountId, async (m, fund) => {
      const total = dto.shares.reduce(
        (a, s) => a + Math.round(s.percent * 100),
        0,
      );
      const ids = new Set(dto.shares.map((s) => s.optionId));
      if (total !== 10_000 || ids.size !== dto.shares.length) {
        throw refuse(
          "splitTotal",
          "The shares of new money must add up to 100%.",
        );
      }
      for (const { optionId } of dto.shares) {
        await this.sharedOption(m, userId, fund, optionId);
      }
      await this.refuseBeforeEarnings(m, userId, fund, dto.effectiveDate, true);
      const input = await readLedgerInput(m, userId, fund);
      this.refuseNewInconsistency(input, {
        ...input,
        splits: [
          ...input.splits.filter((s) => s.effectiveDate !== dto.effectiveDate),
          ...dto.shares.map((s) => ({
            effectiveDate: dto.effectiveDate,
            optionId: s.optionId,
            weight: Math.round(s.percent * 100),
          })),
        ],
      });
      await m.query(
        `DELETE FROM super_option_splits
          WHERE user_id = $1 AND fund_id = $2 AND effective_date = $3`,
        [userId, fund.fundId, dto.effectiveDate],
      );
      for (const share of dto.shares) {
        await m.query(
          `INSERT INTO super_option_splits
             (user_id, fund_id, effective_date, option_id, percent)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            userId,
            fund.fundId,
            dto.effectiveDate,
            share.optionId,
            share.percent,
          ],
        );
      }
    });
  }

  async deleteSplit(
    userId: string,
    accountId: string,
    effectiveDate: string,
  ): Promise<SuperOptionsResponse> {
    return this.locked(userId, accountId, async (m, fund) => {
      const input = await readLedgerInput(m, userId, fund);
      if (!input.splits.some((s) => s.effectiveDate === effectiveDate)) {
        throw new NotFoundException(
          tr("errors.superannuation.splitNotFound", "Split not found"),
        );
      }
      await this.refuseBeforeEarnings(m, userId, fund, effectiveDate, true);
      this.refuseNewInconsistency(input, {
        ...input,
        splits: input.splits.filter((s) => s.effectiveDate !== effectiveDate),
      });
      await m.query(
        `DELETE FROM super_option_splits
          WHERE user_id = $1 AND fund_id = $2 AND effective_date = $3`,
        [userId, fund.fundId, effectiveDate],
      );
    });
  }

  async createSwitch(
    userId: string,
    accountId: string,
    dto: CreateSuperSwitchDto,
  ): Promise<SuperOptionsResponse> {
    return this.locked(userId, accountId, async (m, fund) => {
      if (dto.date > todayYMD()) {
        throw refuse("futureSwitch", "A switch date cannot be in the future");
      }
      if (dto.fromOptionId === dto.toOptionId) {
        throw refuse("switchSame", "Choose two different options.");
      }
      await this.sharedOption(m, userId, fund, dto.fromOptionId);
      await this.sharedOption(m, userId, fund, dto.toOptionId);
      await this.refuseBeforeEarnings(m, userId, fund, dto.date, false);
      const [{ next }]: { next: number }[] = await m.query(
        `SELECT COALESCE(MAX(sequence), 0) + 1 AS next
           FROM super_option_switches WHERE fund_id = $1 AND switch_date = $2`,
        [fund.fundId, dto.date],
      );
      const input = await readLedgerInput(m, userId, fund);
      if (input.rows.length === 0) {
        throw refuse(
          "noLedgerRow",
          "Nothing is recorded in this account yet. Enter a statement or a transaction first.",
        );
      }
      if (replaySuperOptions(input).inconsistent) {
        throw refuse(
          "optionsInconsistent",
          "The fund's entries no longer match its switches. Correct them first.",
        );
      }
      const added = {
        id: "new",
        date: dto.date,
        sequence: next,
        fromOptionId: dto.fromOptionId,
        toOptionId: dto.toOptionId,
        amount: dto.amount,
      };
      this.refuseNewInconsistency(input, {
        ...input,
        switches: [...input.switches, added],
      });
      await m.query(
        `INSERT INTO super_option_switches
           (user_id, fund_id, switch_date, sequence, from_option_id, to_option_id, amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          fund.fundId,
          dto.date,
          next,
          dto.fromOptionId,
          dto.toOptionId,
          dto.amount,
        ],
      );
    });
  }

  async deleteSwitch(
    userId: string,
    accountId: string,
    switchId: string,
  ): Promise<SuperOptionsResponse> {
    return this.locked(userId, accountId, async (m, fund) => {
      const input = await readLedgerInput(m, userId, fund);
      const found = input.switches.find((s) => s.id === switchId);
      if (!found) {
        throw new NotFoundException(
          tr("errors.superannuation.switchNotFound", "Switch not found"),
        );
      }
      await this.refuseBeforeEarnings(m, userId, fund, found.date, false);
      this.refuseNewInconsistency(input, {
        ...input,
        switches: input.switches.filter((s) => s.id !== switchId),
      });
      await m.query(
        `DELETE FROM super_option_switches WHERE id = $1 AND user_id = $2`,
        [switchId, userId],
      );
    });
  }

  /** Records what an option's statement says on a date. */
  async recordBalance(
    userId: string,
    accountId: string,
    optionId: string,
    dto: RecordSuperBalanceDto,
  ): Promise<SuperStatementResult> {
    if (dto.date > todayYMD()) {
      throw refuse(
        "futureStatement",
        "A statement date cannot be in the future",
      );
    }
    const { fund, option } = await withScopedDb(this.dataSource, async (m) => {
      const found = await this.fund(m, userId, accountId);
      return {
        fund: found,
        option: await this.option(m, userId, found, optionId),
      };
    });
    if (option.kind === "value") {
      await this.prices.createManualPrice(
        option.securityId,
        { priceDate: dto.date, closePrice: dto.balance },
        userId,
      );
      return { earnings: 0, transactionId: null };
    }
    // Before the write's transaction: it may create the category.
    const categoryId = await this.statements.adoptEarnings(userId, accountId);
    const written = await withScopedDb(this.dataSource, async (m) => {
      await lockCategoryOwnerShared(m, userId);
      await lockAccountsForBalanceWrite(m, [fund.ledgerId], userId);
      const current = await this.fund(m, userId, accountId);
      await this.sharedOption(m, userId, current, optionId);
      await this.refuseBeforeEarnings(m, userId, current, dto.date, false);
      const input = await readLedgerInput(m, userId, current);
      const later = input.switches.some(
        (s) =>
          s.date > dto.date &&
          (s.fromOptionId === optionId || s.toOptionId === optionId),
      );
      if (later) {
        throw refuse(
          "laterSwitch",
          "A later switch moves money in this option. Delete it first, then enter the statements and switches oldest first.",
        );
      }
      const upTo = (date: string) => ({
        ...input,
        rows: input.rows.filter((r) => r.date <= date),
        // A day's statement comes before its switches.
        switches: input.switches.filter((s) => s.date < date),
      });
      const replay = replaySuperOptions(upTo(dto.date));
      if (replay.inconsistent) {
        throw refuse(
          "optionsInconsistent",
          "The fund's entries no longer match its switches. Correct them first.",
        );
      }
      const ledger = replay.options.reduce(
        (a, o) => a + toScaledUnits(o.balance, current.decimals),
        0n,
      );
      if (ledger === 0n && dto.balance !== 0) {
        throw refuse(
          "noOpeningBalance",
          "Nothing is recorded in this account yet, so the whole balance would count as earnings. Set the account's opening balance to what the investment held before your first transaction, then enter the statement.",
        );
      }
      const held = replay.options.find((o) => o.optionId === optionId)!.balance;
      const earnings = roundMoney(dto.balance - held, current.decimals);
      if (earnings === 0) return { earnings: 0, transaction: null };
      // A switch of the same day follows the statement, and must still fit.
      this.refuseNewInconsistency(input, {
        ...input,
        rows: [
          ...input.rows,
          {
            date: dto.date,
            amount: earnings,
            kind: "earnings" as const,
            optionId,
          },
        ],
      });
      const transaction = await this.transactionsService.create(
        userId,
        {
          accountId: current.ledgerId,
          transactionDate: dto.date,
          amount: earnings,
          currencyCode: current.currencyCode,
          categoryId,
          description: tr(
            "common.superannuation.statementDescription",
            "Investment earnings to the statement balance",
          ),
        },
        { skipRules: true, recordHistory: false },
      );
      await m.query(
        `INSERT INTO super_option_rows (user_id, transaction_id, option_id)
         VALUES ($1, $2, $3)`,
        [userId, transaction.id, optionId],
      );
      return { earnings, transaction };
    });
    if (written.transaction) {
      this.transactionsService.recordCreatedHistory(
        userId,
        written.transaction,
        optionId,
      );
    }
    return {
      earnings: written.earnings,
      transactionId: written.transaction?.id ?? null,
    };
  }

  private async locked(
    userId: string,
    accountId: string,
    write: (m: EntityManager, fund: SuperOptionFund) => Promise<void>,
  ): Promise<SuperOptionsResponse> {
    return withScopedDb(this.dataSource, async (m) => {
      const found = await this.fund(m, userId, accountId);
      await lockAccountsForBalanceWrite(m, [found.ledgerId], userId);
      const fund = await this.fund(m, userId, accountId);
      await write(m, fund);
      return this.read(m, userId, fund);
    });
  }

  private async fund(
    m: EntityManager,
    userId: string,
    accountId: string,
  ): Promise<SuperOptionFund> {
    const fund = await findOptionFund(m, userId, accountId);
    if (!fund) {
      throw new NotFoundException(
        tr(
          "errors.superannuation.fundNotFound",
          "That account is not a superannuation fund",
        ),
      );
    }
    return fund;
  }

  private async option(
    m: EntityManager,
    userId: string,
    fund: SuperOptionFund,
    optionId: string,
  ): Promise<SuperOptionView> {
    const option = (await readOptions(m, userId, fund.fundId)).find(
      (o) => o.id === optionId,
    );
    if (!option) {
      throw new NotFoundException(
        tr(
          "errors.superannuation.optionNotFound",
          "Investment option not found",
        ),
      );
    }
    return option;
  }

  private async sharedOption(
    m: EntityManager,
    userId: string,
    fund: SuperOptionFund,
    optionId: string,
  ): Promise<void> {
    const option = await this.option(m, userId, fund, optionId);
    if (option.kind !== "shared") {
      throw refuse(
        "optionValueOnly",
        "A statement value beside unit holdings takes no split or switch.",
      );
    }
  }

  /**
   * Refuses a change dated before (or on) an earnings row of any option: rows
   * shared by balance would move figures that statement has already stated.
   */
  private async refuseBeforeEarnings(
    m: EntityManager,
    userId: string,
    fund: SuperOptionFund,
    date: string,
    inclusive: boolean,
  ): Promise<void> {
    const rows: unknown[] = await m.query(
      `SELECT 1 FROM transactions t
        WHERE t.user_id = $1 AND t.account_id = $2 AND t.category_id = $3
          AND t.transaction_date ${inclusive ? ">=" : ">"} $4
          AND COALESCE(t.status, '') <> 'VOID'
        LIMIT 1`,
      [userId, fund.ledgerId, fund.earningsCategoryId, date],
    );
    if (rows.length > 0) {
      throw refuse(
        "laterStatement",
        "A later statement is already recorded. Delete its earnings transaction first, then enter the statements oldest first.",
      );
    }
  }

  /** A write may not leave the replay worse than it found it. */
  private refuseNewInconsistency(
    before: SuperOptionLedgerInput,
    after: SuperOptionLedgerInput,
  ): void {
    if (
      !replaySuperOptions(before).inconsistent &&
      replaySuperOptions(after).inconsistent
    ) {
      throw refuse(
        "switchTooLarge",
        "That would move more than the option holds on that date, or leave a later entry short.",
      );
    }
  }

  private async read(
    m: EntityManager,
    userId: string,
    fund: SuperOptionFund,
  ): Promise<SuperOptionsResponse> {
    const options = await readOptions(m, userId, fund.fundId);
    const replay = replaySuperOptions(await readLedgerInput(m, userId, fund));
    const trusted = replay.inconsistent === null;
    return {
      options: options.map((option) => {
        const figures = trusted
          ? replay.options.find((o) => o.optionId === option.id)
          : undefined;
        return {
          ...option,
          balance: figures?.balance ?? null,
          cost: figures?.cost ?? null,
        };
      }),
      splits: await readSplits(m, userId, fund.fundId),
      switches: await readSwitches(m, userId, fund.fundId),
      beforeSwitching: trusted ? replay.beforeSwitching : null,
      inconsistent: replay.inconsistent,
    };
  }
}
