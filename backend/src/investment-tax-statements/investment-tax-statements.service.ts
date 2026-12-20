import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { roundMoney } from "../common/round.util";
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
  constructor(private readonly dataSource: DataSource) {}

  async list(
    userId: string,
    financialYear?: number,
  ): Promise<InvestmentTaxStatementView[]> {
    return withScopedDb(this.dataSource, (m) =>
      this.read(m, userId, { financialYear }),
    );
  }

  async create(
    userId: string,
    dto: CreateInvestmentTaxStatementDto,
  ): Promise<InvestmentTaxStatementView> {
    return withScopedDb(this.dataSource, async (m) => {
      await this.assertHoldingOwned(m, userId, dto.accountId, dto.securityId);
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
          ...amountsOf(dto, null),
        }),
      );
      return this.readOne(m, userId, saved.id);
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateInvestmentTaxStatementDto,
  ): Promise<InvestmentTaxStatementView> {
    return withScopedDb(this.dataSource, async (m) => {
      const repo = m.getRepository(InvestmentTaxStatement);
      const row = await repo.findOne({ where: { id, userId } });
      if (!row) throw statementNotFound(id);
      const next = amountsOf(dto, row);
      // A form resends every figure: only a changed value is written.
      const changes: Partial<StatementAmounts> = {};
      for (const field of STATEMENT_AMOUNT_FIELDS) {
        if (next[field] !== roundMoney(Number(row[field]))) {
          changes[field] = next[field];
        }
      }
      if (Object.keys(changes).length > 0) {
        await repo.update({ id, userId }, changes);
      }
      return this.readOne(m, userId, id);
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      const result = await m
        .getRepository(InvestmentTaxStatement)
        .delete({ id, userId });
      if (!result.affected) throw statementNotFound(id);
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
  ): Promise<void> {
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
      .count({ where: { id: securityId, userId } });
    if (security === 0) {
      throw new NotFoundException(
        tr(
          "errors.investmentTaxStatements.securityNotFound",
          `Security with ID ${securityId} not found`,
          { id: securityId },
        ),
      );
    }
  }

  private async readOne(
    m: EntityManager,
    userId: string,
    id: string,
  ): Promise<InvestmentTaxStatementView> {
    const [row] = await this.read(m, userId, { id });
    if (!row) throw statementNotFound(id);
    return row;
  }

  private async read(
    m: EntityManager,
    userId: string,
    filter: { id?: string; financialYear?: number },
  ): Promise<InvestmentTaxStatementView[]> {
    const params: unknown[] = [userId];
    const clauses = ["s.user_id = $1"];
    if (filter.id) {
      params.push(filter.id);
      clauses.push(`s.id = $${params.length}`);
    }
    if (filter.financialYear !== undefined) {
      params.push(filter.financialYear);
      clauses.push(`s.financial_year = $${params.length}`);
    }
    const rows: RawStatementRow[] = await m.query(
      `SELECT s.id, s.account_id, a.name AS account_name, a.currency_code,
              s.security_id, sec.symbol AS security_symbol,
              sec.name AS security_name, s.financial_year, ${AMOUNT_SELECT}
         FROM investment_tax_statements s
         JOIN accounts a ON a.id = s.account_id
         JOIN securities sec ON sec.id = s.security_id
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
