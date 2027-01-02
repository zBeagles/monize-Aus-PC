import { IsNull, Not } from "typeorm";
import { holdingYears, HoldingPair, HoldingRow } from "./holding-years";
import { INVESTMENT_REPLAY_ORDER } from "../securities/investment-replay.util";
import { NON_VOID_INVESTMENT_STATUS } from "../securities/investment-row-effects.util";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { financialYearRange } from "../common/financial-year.util";
import { roundMoney } from "../common/round.util";
import { ReportCurrencyService } from "../built-in-reports/report-currency.service";
import { HoldingsService } from "../securities/holdings.service";
import {
  InvestmentAction,
  InvestmentTransaction,
} from "../securities/entities/investment-transaction.entity";
import { TransactionStatus } from "../transactions/entities/transaction-status.enum";
import { tr } from "../i18n/translate";
import {
  Account,
  AccountSubType,
  AccountType,
} from "../accounts/entities/account.entity";
import { Security } from "../securities/entities/security.entity";
import {
  CreateInvestmentTaxStatementDto,
  InvestmentTaxStatementAmountsDto,
  UpdateInvestmentTaxStatementDto,
} from "./dto/investment-tax-statement.dto";
import { InvestmentTaxStatement } from "./entities/investment-tax-statement.entity";
import {
  STATEMENT_AMOUNT_COLUMNS,
  STATEMENT_AMOUNT_FIELDS,
  StatementAmounts,
} from "./statement-fields";

/** A statement as the client reads it, with its holding named. */
export interface InvestmentTaxStatementView extends StatementAmounts {
  id: string;
  accountId: string;
  accountName: string;
  /** The account's currency: every figure is in it. */
  currencyCode: string;
  securityId: string;
  securitySymbol: string;
  securityName: string;
  financialYear: number;
  /** The COST_BASE_ADJUSTMENT row the AMIT figures wrote; null when they net to zero. */
  adjustmentTransactionId: string | null;
  /**
   * Whether the holding has a return of capital dated in the same financial
   * year, which the AMIT excess already includes (spec section 6).
   */
  returnOfCapitalInYear: boolean;
  /** A company's dividend statement (item 11), not a trust's (item 13). */
  companyDividend: boolean;
}

export interface SecurityCostBaseView {
  statements: InvestmentTaxStatementView[];
  /** Signed, in the security's currency: negative lowered the cost base. */
  accounts: { accountId: string; amitEffect: number }[];
}

interface RawStatementRow {
  id: string;
  account_id: string;
  account_name: string;
  currency_code: string;
  security_id: string;
  security_symbol: string;
  security_name: string;
  financial_year: number;
  adjustment_transaction_id: string | null;
  return_of_capital_in_year: boolean;
  company_dividend: boolean;
  [column: string]: unknown;
}

const AMOUNT_SELECT = STATEMENT_AMOUNT_FIELDS.map(
  (field) => `s.${STATEMENT_AMOUNT_COLUMNS[field]}`,
).join(", ");

/**
 * End-of-financial-year tax statements, one per security per investment
 * account (HIN) per year (docs/specs/investment-tax-statements.md). Every
 * method takes the owner's id first and touches only that owner's rows; the
 * account and security a statement names are checked as the owner's own in
 * the writing transaction, before the write.
 */
@Injectable()
export class InvestmentTaxStatementsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly holdingsService: HoldingsService,
    private readonly currencyService: ReportCurrencyService,
  ) {}

  async list(
    userId: string,
    financialYear?: number,
  ): Promise<InvestmentTaxStatementView[]> {
    const startMonth =
      await this.currencyService.getFinancialYearStartMonth(userId);
    return withScopedDb(this.dataSource, (m) =>
      this.read(m, userId, { financialYear }, startMonth),
    );
  }

  /**
   * Which accounts need a statement for which securities, by year
   * (`holdingYears`). The form filters its two pickers with it.
   */
  async holdingPairs(userId: string, through?: number): Promise<HoldingPair[]> {
    const startMonth =
      await this.currencyService.getFinancialYearStartMonth(userId);
    const rows = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(InvestmentTransaction).find({
        // status != 'VOID': a voided trade moved no units.
        where: {
          userId,
          securityId: Not(IsNull()),
          status: NON_VOID_INVESTMENT_STATUS,
        },
        order: INVESTMENT_REPLAY_ORDER,
      }),
    );
    // A year far past any statement bounds the loop, whatever was asked.
    return holdingYears(
      rows as HoldingRow[],
      startMonth,
      through === undefined ? undefined : Math.min(through, 2200),
    );
  }

  /**
   * One security's statements (every year) and how much their AMIT figures
   * have moved each account's current cost base.
   */
  async securityCostBase(
    userId: string,
    securityId: string,
  ): Promise<SecurityCostBaseView> {
    const startMonth =
      await this.currencyService.getFinancialYearStartMonth(userId);
    return withScopedDb(this.dataSource, async (m) => {
      const statements = await this.read(m, userId, { securityId }, startMonth);
      const effects = await this.holdingsService.costBaseAdjustmentEffects(
        userId,
        securityId,
        m,
      );
      return {
        statements,
        accounts: [...effects].map(([accountId, amitEffect]) => ({
          accountId,
          amitEffect,
        })),
      };
    });
  }

  async create(
    userId: string,
    dto: CreateInvestmentTaxStatementDto,
  ): Promise<InvestmentTaxStatementView> {
    const startMonth =
      await this.currencyService.getFinancialYearStartMonth(userId);
    return withScopedDb(this.dataSource, async (m) => {
      const holding = await this.assertHoldingOwned(
        m,
        userId,
        dto.accountId,
        dto.securityId,
      );
      const amounts = amountsOf(dto, null);
      assertAdjustmentCurrency(holding, amounts);
      const repo = m.getRepository(InvestmentTaxStatement);
      const existing = await repo.count({
        where: {
          userId,
          accountId: dto.accountId,
          securityId: dto.securityId,
          financialYear: dto.financialYear,
        },
      });
      if (existing > 0) {
        throw new ConflictException(
          tr(
            "errors.investmentTaxStatements.duplicate",
            `This holding already has a tax statement for FY${dto.financialYear}. Edit that statement instead.`,
            { year: dto.financialYear },
          ),
        );
      }
      const saved = await repo.save(
        repo.create({
          userId,
          accountId: dto.accountId,
          securityId: dto.securityId,
          financialYear: dto.financialYear,
          companyDividend:
            dto.companyDividend ?? holding.securityType === "STOCK",
          ...amounts,
        }),
      );
      await this.syncAdjustment(m, userId, saved, startMonth);
      return this.readOne(m, userId, saved.id, startMonth);
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateInvestmentTaxStatementDto,
  ): Promise<InvestmentTaxStatementView> {
    const startMonth =
      await this.currencyService.getFinancialYearStartMonth(userId);
    return withScopedDb(this.dataSource, async (m) => {
      const repo = m.getRepository(InvestmentTaxStatement);
      const row = await repo.findOne({
        where: { id, userId },
        lock: { mode: "pessimistic_write" },
      });
      if (!row) throw statementNotFound(id);
      const next = amountsOf(dto, row);
      // Refused before anything is written (CBA currency rule).
      assertAdjustmentCurrency(
        await this.assertHoldingOwned(m, userId, row.accountId, row.securityId),
        next,
      );
      // A form resends every figure: only a changed value is written.
      const changes: Partial<StatementAmounts & { companyDividend: boolean }> =
        {};
      const { companyDividend } = dto;
      if (
        typeof companyDividend === "boolean" &&
        companyDividend !== row.companyDividend
      ) {
        changes.companyDividend = companyDividend;
      }
      for (const field of STATEMENT_AMOUNT_FIELDS) {
        if (next[field] !== roundMoney(Number(row[field]))) {
          changes[field] = next[field];
        }
      }
      if (Object.keys(changes).length > 0) {
        await repo.update({ id, userId }, changes);
      }
      await this.syncAdjustment(m, userId, { ...row, ...next }, startMonth);
      return this.readOne(m, userId, id, startMonth);
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      const repo = m.getRepository(InvestmentTaxStatement);
      const row = await repo.findOne({
        where: { id, userId },
        lock: { mode: "pessimistic_write" },
      });
      if (!row) throw statementNotFound(id);
      const adjustmentId = row.adjustmentTransactionId;
      await repo.delete({ id, userId });
      // CBA-1: the statement's adjustment goes with it.
      if (adjustmentId) {
        // includes VOID rows: records written -- the statement's own row goes
        // whatever its status.
        await m
          .getRepository(InvestmentTransaction)
          .delete({ id: adjustmentId, userId });
        await this.rebuildHolding(m, userId, row);
      }
    });
  }

  /**
   * The account must be the owner's investment account that holds securities
   * (a standalone investment account or the brokerage half of a pair, never
   * the cash half), and the security the owner's own.
   */
  private async assertHoldingOwned(
    m: EntityManager,
    userId: string,
    accountId: string,
    securityId: string,
  ): Promise<HoldingCurrencies> {
    const account = await m
      .getRepository(Account)
      .findOne({ where: { id: accountId, userId } });
    if (!account) {
      throw new NotFoundException(
        tr(
          "errors.investmentTaxStatements.accountNotFound",
          `Account with ID ${accountId} not found`,
          { id: accountId },
        ),
      );
    }
    if (
      account.accountType !== AccountType.INVESTMENT ||
      account.accountSubType === AccountSubType.INVESTMENT_CASH
    ) {
      throw new BadRequestException(
        tr(
          "errors.investmentTaxStatements.notAnInvestmentAccount",
          `${account.name} does not hold securities. Choose the investment account the security is held in.`,
          { name: account.name },
        ),
      );
    }
    const security = await m
      .getRepository(Security)
      .findOne({ where: { id: securityId, userId } });
    if (!security) {
      throw new NotFoundException(
        tr(
          "errors.investmentTaxStatements.securityNotFound",
          `Security with ID ${securityId} not found`,
          { id: securityId },
        ),
      );
    }
    return {
      accountCurrency: account.currencyCode,
      securityCurrency: security.currencyCode,
      securitySymbol: security.symbol,
      securityType: security.securityType,
    };
  }

  /**
   * CBA-1: create, update or delete the COST_BASE_ADJUSTMENT row the
   * statement's AMIT figures call for, on the last day of its financial year,
   * then rebuild the holding from its ledger. Runs in the statement's own
   * transaction, so a failure leaves neither written.
   */
  private async syncAdjustment(
    m: EntityManager,
    userId: string,
    statement: Pick<
      InvestmentTaxStatement,
      | "id"
      | "accountId"
      | "securityId"
      | "financialYear"
      | "adjustmentTransactionId"
      | "amitCostBaseIncrease"
      | "amitCostBaseDecrease"
    >,
    startMonth: number,
  ): Promise<void> {
    const net = netAdjustment(statement);
    // includes VOID rows: records read and written -- the statement's own row,
    // whatever its status.
    const txRepo = m.getRepository(InvestmentTransaction);
    const existing = statement.adjustmentTransactionId
      ? await txRepo.findOne({
          where: { id: statement.adjustmentTransactionId, userId },
        })
      : null;
    const transactionDate = financialYearRange(
      statement.financialYear,
      startMonth,
    ).endDate;
    const description = `AMIT cost base adjustment FY${statement.financialYear}`;

    if (net === 0) {
      if (!existing) return;
      await m
        .getRepository(InvestmentTaxStatement)
        .update(
          { id: statement.id, userId },
          { adjustmentTransactionId: null },
        );
      await txRepo.delete({ id: existing.id, userId });
    } else if (existing) {
      if (
        roundMoney(Number(existing.totalAmount)) === net &&
        existing.transactionDate === transactionDate
      ) {
        return;
      }
      await txRepo.update(
        { id: existing.id, userId },
        { totalAmount: net, transactionDate, description },
      );
    } else {
      const created = await txRepo.save(
        txRepo.create({
          userId,
          accountId: statement.accountId,
          securityId: statement.securityId,
          action: InvestmentAction.COST_BASE_ADJUSTMENT,
          transactionDate,
          quantity: null,
          price: null,
          commission: 0,
          totalAmount: net,
          exchangeRate: 1,
          description,
          status: TransactionStatus.CLEARED,
        }),
      );
      await m
        .getRepository(InvestmentTaxStatement)
        .update(
          { id: statement.id, userId },
          { adjustmentTransactionId: created.id },
        );
    }
    await this.rebuildHolding(m, userId, statement);
  }

  private async rebuildHolding(
    m: EntityManager,
    userId: string,
    holding: { accountId: string; securityId: string },
  ): Promise<void> {
    await this.holdingsService.rebuildScopesFromTransactions(
      userId,
      [{ accountId: holding.accountId, securityId: holding.securityId }],
      m,
    );
  }

  private async readOne(
    m: EntityManager,
    userId: string,
    id: string,
    startMonth: number,
  ): Promise<InvestmentTaxStatementView> {
    const [row] = await this.read(m, userId, { id }, startMonth);
    if (!row) throw statementNotFound(id);
    return row;
  }

  private async read(
    m: EntityManager,
    userId: string,
    filter: { id?: string; financialYear?: number; securityId?: string },
    startMonth: number,
  ): Promise<InvestmentTaxStatementView[]> {
    const params: unknown[] = [userId, startMonth];
    const clauses = ["s.user_id = $1"];
    if (filter.id) {
      params.push(filter.id);
      clauses.push(`s.id = $${params.length}`);
    }
    if (filter.securityId) {
      params.push(filter.securityId);
      clauses.push(`s.security_id = $${params.length}`);
    }
    if (filter.financialYear !== undefined) {
      params.push(filter.financialYear);
      clauses.push(`s.financial_year = $${params.length}`);
    }
    const rows: RawStatementRow[] = await m.query(
      `SELECT s.id, s.account_id, a.name AS account_name, a.currency_code,
              s.security_id, sec.symbol AS security_symbol,
              sec.name AS security_name, s.financial_year,
              s.adjustment_transaction_id, s.company_dividend,
              EXISTS (
                SELECT 1 FROM investment_transactions it
                 WHERE it.user_id = s.user_id
                   AND it.account_id = s.account_id
                   AND it.security_id = s.security_id
                   AND it.action = 'RETURN_OF_CAPITAL'
                   AND it.status != 'VOID'
                   AND it.transaction_date >= fy.start_date
                   AND it.transaction_date < fy.start_date + INTERVAL '1 year'
              ) AS return_of_capital_in_year,
              ${AMOUNT_SELECT}
         FROM investment_tax_statements s
         JOIN accounts a ON a.id = s.account_id
         JOIN securities sec ON sec.id = s.security_id
        CROSS JOIN LATERAL (
          SELECT make_date(
                   s.financial_year - CASE WHEN $2::int = 1 THEN 0 ELSE 1 END,
                   $2::int,
                   1
                 ) AS start_date
        ) fy
        WHERE ${clauses.join(" AND ")}
        ORDER BY s.financial_year DESC, a.name, sec.symbol, s.id`,
      params,
    );
    return rows.map(toView);
  }
}

/**
 * The figures a write stores: each one the request gives, rounded to money
 * places; otherwise the stored one (an update) or zero (a create).
 */
function amountsOf(
  dto: InvestmentTaxStatementAmountsDto,
  stored: StatementAmounts | null,
): StatementAmounts {
  const out = {} as StatementAmounts;
  for (const field of STATEMENT_AMOUNT_FIELDS) {
    const given = dto[field];
    out[field] =
      given !== undefined && given !== null
        ? roundMoney(Number(given))
        : roundMoney(Number(stored?.[field] ?? 0));
  }
  return out;
}

function toView(row: RawStatementRow): InvestmentTaxStatementView {
  const amounts = {} as StatementAmounts;
  for (const field of STATEMENT_AMOUNT_FIELDS) {
    amounts[field] = Number(row[STATEMENT_AMOUNT_COLUMNS[field]] ?? 0);
  }
  return {
    id: row.id,
    accountId: row.account_id,
    accountName: row.account_name,
    currencyCode: row.currency_code,
    securityId: row.security_id,
    securitySymbol: row.security_symbol,
    securityName: row.security_name,
    financialYear: Number(row.financial_year),
    adjustmentTransactionId: row.adjustment_transaction_id ?? null,
    returnOfCapitalInYear: row.return_of_capital_in_year === true,
    companyDividend: row.company_dividend === true,
    ...amounts,
  };
}

function statementNotFound(id: string): NotFoundException {
  return new NotFoundException(
    tr(
      "errors.investmentTaxStatements.notFound",
      `Tax statement with ID ${id} not found`,
      { id },
    ),
  );
}

interface HoldingCurrencies {
  accountCurrency: string;
  securityCurrency: string;
  securitySymbol: string;
  securityType: string | null;
}

/** The signed AMIT net: increase less decrease, to money places. */
function netAdjustment(amounts: {
  amitCostBaseIncrease: number;
  amitCostBaseDecrease: number;
}): number {
  return roundMoney(
    Number(amounts.amitCostBaseIncrease) - Number(amounts.amitCostBaseDecrease),
  );
}

/**
 * The statement's figures are in the account's currency and the cost base in
 * the security's. AMIT statements come from Australian trusts whose units are
 * in the same currency as the account that holds them, so a non-zero AMIT net
 * across two currencies is refused before anything is written rather than
 * converted at a guessed rate (docs/specs/amit-cost-base-adjustment.md
 * section 5).
 */
function assertAdjustmentCurrency(
  holding: HoldingCurrencies,
  amounts: { amitCostBaseIncrease: number; amitCostBaseDecrease: number },
): void {
  if (netAdjustment(amounts) === 0) return;
  if (holding.accountCurrency === holding.securityCurrency) return;
  throw new BadRequestException(
    tr(
      "errors.investmentTaxStatements.adjustmentCurrencyMismatch",
      `The AMIT cost base figures cannot be applied: ${holding.securitySymbol} is in ${holding.securityCurrency} but the account is in ${holding.accountCurrency}. Leave the AMIT figures at zero and adjust the cost base another way.`,
      {
        symbol: holding.securitySymbol,
        securityCurrency: holding.securityCurrency,
        accountCurrency: holding.accountCurrency,
      },
    ),
  );
}
