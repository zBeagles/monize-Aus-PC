import { SUPER_CATEGORY_NAMES } from "../categories/default-categories";
import { Category } from "../categories/entities/category.entity";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager, In, IsNull } from "typeorm";
import { AccountBalancesReportService } from "../accounts/account-balances-report.service";
import {
  Account,
  AccountSubType,
  AccountType,
} from "../accounts/entities/account.entity";
import { Currency } from "../currencies/entities/currency.entity";
import { todayYMD } from "../common/date-utils";
import { preferredCurrency } from "../common/default-currency.util";
import { lockAccountsForBalanceWrite } from "../common/db/locks";
import { withScopedDb } from "../common/db/scoped-db";
import { assertCategoryOwned } from "../common/owned-references.util";
import { FIAT_MONEY_DECIMALS, sumMoney } from "../common/round.util";
import { tr } from "../i18n/translate";
import { UserPreference } from "../users/entities/user-preference.entity";
import {
  UpdateSuperannuationSettingsDto,
  UpsertSuperannuationFundDto,
} from "./dto/superannuation.dto";
import {
  SuperannuationFund,
  SuperTrackingMethod,
} from "./entities/superannuation-fund.entity";
import {
  assertNoInvestmentTransactions,
  readSuperBalances,
} from "./super-balance.queries";
import { readSuperUnitValues, SuperUnitFund } from "./super-unit-values";
import { detectedSuperFundSql } from "../common/asset-value-change-filter.util";
import { SuperannuationSettings } from "./entities/superannuation-settings.entity";
import {
  assembleSuperannuationSummary,
  CONCESSIONAL_ROLES,
  roleField,
  SUPER_ROLES,
  SuperannuationSummary,
  SuperCategoryTotal,
  SuperFundInput,
  SuperMemberInput,
  SuperRole,
  SuperRoleCategories,
  SuperUncategorisedTransfers,
} from "./superannuation-summary";
import { concessionalCapFor } from "./super-law";
import {
  superannuationYear,
  superannuationYearOf,
} from "./superannuation-year";

/** A person's recorded concessional contributions, year by year. */
export interface SuperContributionHistory {
  currencyCode: string;
  settingsCap: number;
  /** One entry per owner group, as the summary's `people`. */
  people: Array<{
    householdMemberId: string | null;
    /** The first day any of their funds has a row; `null` with none. */
    firstDate: string | null;
    /** Contributions per year; `null` where another currency holds some. */
    byYear: Map<number, number | null>;
  }>;
}

/**
 * The caps the settings start from before the owner saves their own: the
 * 2026-27 figures. They are a starting point only; the owner keeps the caps
 * current in settings, so nothing here has to change when the law does.
 */
export const DEFAULT_CONCESSIONAL_CAP = 32_500;
export const DEFAULT_NON_CONCESSIONAL_CAP = 130_000;

/** The settings as the page reads them; `saved` is false for the defaults. */
export interface SuperannuationSettingsView extends SuperRoleCategoriesFields {
  concessionalCap: number;
  nonConcessionalCap: number;
  currencyCode: string;
  saved: boolean;
}

type SuperRoleCategoriesFields = {
  [K in (typeof SUPER_ROLES)[number] as `${K}CategoryId`]: string | null;
};

export interface SuperannuationFundView {
  id: string;
  accountId: string;
  accountName: string;
  /** The cash half of a pair; `null` for a standalone account. */
  linkedAccountId: string | null;
  currencyCode: string;
  isClosed: boolean;
  preservationDate: string | null;
  /** The member who owns the fund's account; `null` when not assigned. */
  householdMemberId: string | null;
  fundName: string | null;
  trackingMethod: SuperTrackingMethod;
  /**
   * True when the account is a fund because it holds a Super Fund security,
   * not because a `superannuation_funds` row was saved for it. Its `id` is the
   * account's id; saving a date, name or method creates the row.
   */
  detected: boolean;
  /** What marks its earnings rows; `null` for units, or before the first. */
  earningsCategoryId: string | null;
}

function duplicateRoleCategory(): BadRequestException {
  return new BadRequestException(
    tr(
      "errors.superannuation.duplicateRoleCategory",
      "Choose a different category for each kind of contribution and deduction",
    ),
  );
}

/**
 * Australian superannuation (docs/specs/superannuation.md). Every method takes
 * the owner's id first and reads only that owner's rows; the ledger is read,
 * never written.
 */
@Injectable()
export class SuperannuationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly balancesReport: AccountBalancesReportService,
  ) {}

  async getSettings(userId: string): Promise<SuperannuationSettingsView> {
    return withScopedDb(this.dataSource, (m) => this.readSettings(m, userId));
  }

  async updateSettings(
    userId: string,
    dto: UpdateSuperannuationSettingsDto,
  ): Promise<SuperannuationSettingsView> {
    return withScopedDb(this.dataSource, async (m) => {
      const chosen = SUPER_ROLES.map((r) => dto[roleField(r)]).filter(
        (id): id is string => !!id,
      );
      // One category marking two kinds would count its rows twice.
      if (new Set(chosen).size !== chosen.length) {
        throw duplicateRoleCategory();
      }
      for (const id of chosen) await assertCategoryOwned(m, userId, id);
      const currency = await m
        .getRepository(Currency)
        .findOne({ where: { code: dto.currencyCode } });
      if (!currency) {
        throw new NotFoundException(
          tr(
            "errors.currencies.notFound",
            `Currency "${dto.currencyCode}" not found`,
            { code: dto.currencyCode },
          ),
        );
      }
      const row: Partial<SuperannuationSettings> = {
        userId,
        concessionalCap: dto.concessionalCap,
        nonConcessionalCap: dto.nonConcessionalCap,
        currencyCode: dto.currencyCode,
      };
      for (const role of SUPER_ROLES) {
        row[roleField(role)] = dto[roleField(role)] ?? null;
      }
      // One row per owner, held by the unique index on user_id.
      await m.getRepository(SuperannuationSettings).upsert(row, ["userId"]);
      return this.readSettings(m, userId);
    });
  }

  /**
   * Saves a category as the role's marker where the owner has chosen none. A
   * choice already saved is never replaced; before the first save the settings
   * only propose the categories of the default names.
   */
  async adoptRoleCategory(
    userId: string,
    role: SuperRole,
    categoryId: string,
  ): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      const { saved, ...settings } = await this.readSettings(m, userId);
      if (saved && settings[roleField(role)]) return;
      // One category marking two kinds would count its rows twice.
      if (
        SUPER_ROLES.some(
          (r) => r !== role && settings[roleField(r)] === categoryId,
        )
      ) {
        throw duplicateRoleCategory();
      }
      const repo = m.getRepository(SuperannuationSettings);
      if (saved) {
        await repo.update(
          { userId, [roleField(role)]: IsNull() },
          { [roleField(role)]: categoryId },
        );
        return;
      }
      await repo.upsert(
        { userId, ...settings, [roleField(role)]: categoryId },
        ["userId"],
      );
    });
  }

  async listFunds(userId: string): Promise<SuperannuationFundView[]> {
    return withScopedDb(this.dataSource, (m) => this.readFunds(m, userId));
  }

  async upsertFund(
    userId: string,
    accountId: string,
    dto: UpsertSuperannuationFundDto,
  ): Promise<SuperannuationFundView> {
    return withScopedDb(this.dataSource, async (m) => {
      const fundAccountId = await this.resolveFundAccountId(
        m,
        userId,
        accountId,
      );
      if (dto.trackingMethod === "balance") {
        await assertNoInvestmentTransactions(m, userId, fundAccountId);
      }
      if (dto.trackingMethod) {
        await this.refuseWithOptions(
          m,
          userId,
          fundAccountId,
          dto.trackingMethod,
        );
      }
      // One row per account, held by the unique index on account_id. A field
      // left out of the request keeps what the row holds.
      await m.getRepository(SuperannuationFund).upsert(
        {
          userId,
          accountId: fundAccountId,
          preservationDate: dto.preservationDate ?? null,
          ...(dto.fundName !== undefined && { fundName: dto.fundName }),
          ...(dto.trackingMethod && { trackingMethod: dto.trackingMethod }),
        },
        ["accountId"],
      );
      const funds = await this.readFunds(m, userId);
      return funds.find((f) => f.accountId === fundAccountId)!;
    });
  }

  async removeFund(userId: string, accountId: string): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      const fundAccountId = await this.resolveFundAccountId(
        m,
        userId,
        accountId,
      );
      await this.refuseWithOptions(m, userId, fundAccountId, null);
      await m
        .getRepository(SuperannuationFund)
        .delete({ userId, accountId: fundAccountId });
    });
  }

  /**
   * A fund's investment options depend on how it is tracked, and removing the
   * fund would take their history with it (super-fund-options.md section 4).
   */
  private async refuseWithOptions(
    m: EntityManager,
    userId: string,
    fundAccountId: string,
    trackingMethod: SuperTrackingMethod | null,
  ): Promise<void> {
    const ledgers: { id: string }[] = await m.query(
      `SELECT COALESCE(linked_account_id, id) AS id FROM accounts
        WHERE id = $1 AND user_id = $2`,
      [fundAccountId, userId],
    );
    // The lock `addOption` holds, so neither can pass the other's check.
    await lockAccountsForBalanceWrite(
      m,
      ledgers.map((l) => l.id),
      userId,
    );
    const rows: unknown[] = await m.query(
      `SELECT 1 FROM super_fund_options o
         JOIN superannuation_funds f ON f.id = o.fund_id
        WHERE f.user_id = $1 AND f.account_id = $2
          AND ($3::text IS NULL OR f.tracking_method <> $3)
        LIMIT 1`,
      [userId, fundAccountId, trackingMethod],
    );
    if (rows.length > 0) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.fundHasOptions",
          "Remove the fund's investment options first.",
        ),
      );
    }
  }

  async summary(
    userId: string,
    financialYear?: number,
  ): Promise<SuperannuationSummary> {
    const today = todayYMD();
    const year = superannuationYear(
      financialYear ?? superannuationYearOf(today),
    );
    const closingDate = year.endDate < today ? year.endDate : today;
    const read = await withScopedDb(this.dataSource, async (m) => {
      const settings = await this.readSettings(m, userId);
      const funds = await this.readFunds(m, userId);
      const roles = Object.fromEntries(
        SUPER_ROLES.map((r) => [r, settings[roleField(r)]]),
      ) as SuperRoleCategories;
      const categoryIds = SUPER_ROLES.map((r) => roles[r]).filter(
        (id): id is string => !!id,
      );
      const categoryTotals =
        funds.length === 0 || categoryIds.length === 0
          ? []
          : await this.queryCategoryTotals(
              m,
              userId,
              year.startDate,
              year.endDate,
              categoryIds,
            );
      const uncategorisedTransfers =
        funds.length === 0
          ? []
          : await this.queryUncategorisedTransfers(
              m,
              userId,
              year.startDate,
              year.endDate,
            );
      const balances = await readSuperBalances(
        m,
        userId,
        funds.filter((f) => f.trackingMethod === "balance"),
        year.startDate,
        closingDate,
      );
      const unitFunds: SuperUnitFund[] = funds
        .filter((f) => f.trackingMethod === "units")
        .map((f) => ({
          id: f.id,
          accountId: f.accountId,
          cashAccountId: f.linkedAccountId,
        }));
      const fundInputs: SuperFundInput[] = funds.map((f) => ({
        fundName: f.fundName,
        trackingMethod: f.trackingMethod,
        balances: balances.get(f.id) ?? null,
        fundId: f.id,
        accountId: f.accountId,
        accountName: f.accountName,
        currencyCode: f.currencyCode,
        preservationDate: f.preservationDate,
        householdMemberId: f.householdMemberId,
      }));
      // Members are read only when a fund has an owner to group by.
      const members: SuperMemberInput[] = funds.some(
        (f) => f.householdMemberId !== null,
      )
        ? await this.readMembers(m, userId)
        : [];
      return {
        unitFunds,
        input: {
          year,
          today,
          currencyCode: settings.currencyCode,
          concessionalCap: concessionalCapFor(
            year.financialYear,
            superannuationYearOf(today),
            settings.concessionalCap,
          ),
          nonConcessionalCap: settings.nonConcessionalCap,
          roles,
          funds: fundInputs,
          members,
          categoryTotals,
          uncategorisedTransfers,
        },
      };
    });
    // After the transaction: valuing may fetch a missing price or rate.
    const unitValues = await readSuperUnitValues(
      this.balancesReport,
      userId,
      read.unitFunds,
      // 30 June before the year, which starts on 1 July.
      `${year.startDate.slice(0, 4)}-06-30`,
      closingDate,
    );
    return assembleSuperannuationSummary({
      ...read.input,
      funds: read.input.funds.map((f) => ({
        ...f,
        balances: unitValues.get(f.fundId) ?? f.balances,
      })),
    });
  }

  /**
   * Each person's concessional contributions from `fromDate` to `toDate`, by
   * superannuation year: the same rows the summary counts, grouped by year.
   */
  async contributionHistory(
    m: EntityManager,
    userId: string,
    fromDate: string,
    toDate: string,
  ): Promise<SuperContributionHistory> {
    const settings = await this.readSettings(m, userId);
    const funds = await this.readFunds(m, userId);
    const categoryIds = CONCESSIONAL_ROLES.map(
      (r) => settings[roleField(r)],
    ).filter((id): id is string => !!id);
    const rows =
      funds.length === 0 || categoryIds.length === 0
        ? []
        : await this.queryCategoryTotals(
            m,
            userId,
            fromDate,
            toDate,
            categoryIds,
          );
    const firsts: Array<{ fund_id: string; first_date: string }> =
      funds.length === 0
        ? []
        : await m.query(
            `WITH ${FUND_ACCOUNTS_CTE}
             SELECT fa.fund_id,
                    TO_CHAR(MIN(t.transaction_date), 'YYYY-MM-DD') AS first_date
               FROM transactions t
               JOIN fund_accounts fa ON fa.account_id = t.account_id
              WHERE t.user_id = $1
                AND (t.status IS NULL OR t.status <> 'VOID')
              GROUP BY fa.fund_id`,
            [userId],
          );
    const owners = [...new Set(funds.map((f) => f.householdMemberId))];
    return {
      currencyCode: settings.currencyCode,
      settingsCap: settings.concessionalCap,
      people: owners.map((owner) => {
        const own = new Map(
          funds
            .filter((f) => f.householdMemberId === owner)
            .map((f) => [f.id, f.currencyCode]),
        );
        const dates = firsts
          .filter((r) => own.has(r.fund_id))
          .map((r) => r.first_date)
          .sort();
        const amounts = new Map<number, number[]>();
        const foreign = new Set<number>();
        for (const row of rows) {
          const currency = own.get(row.fundId);
          if (currency === undefined || row.amount === 0) continue;
          if (currency !== settings.currencyCode) {
            foreign.add(row.financialYear);
          }
          amounts.set(row.financialYear, [
            ...(amounts.get(row.financialYear) ?? []),
            row.amount,
          ]);
        }
        return {
          householdMemberId: owner,
          firstDate: dates[0] ?? null,
          byYear: new Map(
            [...amounts].map(([year, parts]) => [
              year,
              foreign.has(year) ? null : sumMoney(parts, FIAT_MONEY_DECIMALS),
            ]),
          ),
        };
      }),
    };
  }

  /** The owner's top-level default super categories, by name. */
  private async defaults(
    m: EntityManager,
    userId: string,
  ): Promise<Map<string, string>> {
    const found = await m.getRepository(Category).find({
      where: {
        userId,
        parentId: IsNull(),
        isHidden: false,
        name: In(Object.values(SUPER_CATEGORY_NAMES)),
      },
    });
    return new Map(found.map((c) => [c.name, c.id]));
  }

  private async readSettings(
    m: EntityManager,
    userId: string,
  ): Promise<SuperannuationSettingsView> {
    const row = await m
      .getRepository(SuperannuationSettings)
      .findOne({ where: { userId } });
    // Before the first save, a role is the default category of its name.
    const byName = row
      ? new Map<string, string>()
      : await this.defaults(m, userId);
    const roleFields = Object.fromEntries(
      SUPER_ROLES.map((r) => [
        roleField(r),
        row
          ? (row[roleField(r)] ?? null)
          : (byName.get(SUPER_CATEGORY_NAMES[r]) ?? null),
      ]),
    ) as SuperRoleCategoriesFields;
    if (row) {
      return {
        concessionalCap: Number(row.concessionalCap),
        nonConcessionalCap: Number(row.nonConcessionalCap),
        currencyCode: row.currencyCode,
        ...roleFields,
        saved: true,
      };
    }
    const pref = await m
      .getRepository(UserPreference)
      .findOne({ where: { userId } });
    return {
      concessionalCap: DEFAULT_CONCESSIONAL_CAP,
      nonConcessionalCap: DEFAULT_NON_CONCESSIONAL_CAP,
      currencyCode: preferredCurrency(pref),
      ...roleFields,
      saved: false,
    };
  }

  private async readFunds(
    m: EntityManager,
    userId: string,
  ): Promise<SuperannuationFundView[]> {
    const rows: {
      id: string;
      account_id: string;
      name: string;
      currency_code: string;
      is_closed: boolean;
      preservation_date: string | null;
      household_member_id: string | null;
      fund_name: string | null;
      tracking_method: SuperTrackingMethod;
      linked_account_id: string | null;
      detected: boolean;
      earnings_category_id: string | null;
    }[] = await m.query(
      `SELECT * FROM (
         SELECT f.id, f.account_id, a.name, a.currency_code, a.is_closed,
                TO_CHAR(f.preservation_date, 'YYYY-MM-DD') AS preservation_date,
                a.household_member_id, f.fund_name, f.tracking_method,
                a.linked_account_id, FALSE AS detected,
                CASE WHEN f.tracking_method = 'balance'
                     THEN acc.asset_category_id END AS earnings_category_id
           FROM superannuation_funds f
           JOIN accounts a ON a.id = f.account_id
           JOIN accounts acc
             ON acc.id = COALESCE(a.linked_account_id, a.id)
          WHERE f.user_id = $1
         UNION ALL
         SELECT a.id, a.id, a.name, a.currency_code, a.is_closed,
                NULL, a.household_member_id, NULL, 'units', a.linked_account_id,
                TRUE, NULL
           FROM accounts a
          WHERE a.user_id = $1 AND ${DETECTED_FUND_PREDICATE}
       ) funds
       ORDER BY name, id`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      accountName: r.name,
      linkedAccountId: r.linked_account_id ?? null,
      currencyCode: r.currency_code,
      isClosed: r.is_closed === true,
      preservationDate: r.preservation_date,
      householdMemberId: r.household_member_id ?? null,
      fundName: r.fund_name ?? null,
      trackingMethod: r.tracking_method ?? "units",
      detected: r.detected === true,
      earningsCategoryId: r.earnings_category_id ?? null,
    }));
  }

  /** The household members, in the display order every page uses. */
  private async readMembers(
    m: EntityManager,
    userId: string,
  ): Promise<SuperMemberInput[]> {
    const rows: { id: string; name: string }[] = await m.query(
      `SELECT id, name FROM household_members
        WHERE user_id = $1
        ORDER BY sort_order, name, id`,
      [userId],
    );
    return rows.map((r) => ({ id: r.id, name: r.name }));
  }

  /**
   * The account a fund is keyed by: the brokerage half of a pair (a cash id
   * is moved to its partner, so the two halves are one fund), or a standalone
   * investment account. Anything else is refused.
   */
  private async resolveFundAccountId(
    m: EntityManager,
    userId: string,
    accountId: string,
  ): Promise<string> {
    const account = await m
      .getRepository(Account)
      .findOne({ where: { id: accountId, userId } });
    if (!account) {
      throw new NotFoundException(
        tr(
          "errors.accounts.accountWithIdNotFound",
          `Account with ID ${accountId} not found`,
          { id: accountId },
        ),
      );
    }
    if (account.accountType !== AccountType.INVESTMENT) {
      throw new BadRequestException(
        tr(
          "errors.superannuation.notInvestmentAccount",
          "Only an investment account can be a superannuation fund",
        ),
      );
    }
    if (
      account.accountSubType === AccountSubType.INVESTMENT_CASH &&
      account.linkedAccountId
    ) {
      return account.linkedAccountId;
    }
    return account.id;
  }

  /**
   * Each fund's signed sum, per role category, of the year's rows in either
   * half of the fund: a whole row carrying the category, or a split line of
   * one. VOID rows moved nothing and are left out.
   */
  private async queryCategoryTotals(
    m: EntityManager,
    userId: string,
    startDate: string,
    endDate: string,
    categoryIds: string[],
  ): Promise<Array<SuperCategoryTotal & { financialYear: number }>> {
    const rows: {
      fund_id: string;
      category_id: string;
      financial_year: number;
      amount: string;
    }[] = await m.query(
      `WITH ${FUND_ACCOUNTS_CTE},
         lines AS (
           SELECT fa.fund_id, t.category_id, t.amount, t.transaction_date
             FROM transactions t
             JOIN fund_accounts fa ON fa.account_id = t.account_id
            WHERE t.user_id = $1
              AND t.is_split IS NOT TRUE
              AND t.parent_transaction_id IS NULL
              AND t.category_id = ANY($4::uuid[])
              AND t.transaction_date BETWEEN $2 AND $3
              AND (t.status IS NULL OR t.status <> 'VOID')
           UNION ALL
           SELECT fa.fund_id, ts.category_id, ts.amount, t.transaction_date
             FROM transaction_splits ts
             JOIN transactions t ON t.id = ts.transaction_id
             JOIN fund_accounts fa ON fa.account_id = t.account_id
            WHERE t.user_id = $1
              AND t.is_split = true
              AND ts.kind = 'category'
              AND ts.category_id = ANY($4::uuid[])
              AND t.transaction_date BETWEEN $2 AND $3
              AND (t.status IS NULL OR t.status <> 'VOID')
         )
         SELECT fund_id, category_id,
                EXTRACT(YEAR FROM transaction_date + INTERVAL '6 months')::int
                  AS financial_year,
                SUM(amount)::text AS amount
           FROM lines
          GROUP BY fund_id, category_id, financial_year`,
      [userId, startDate, endDate, categoryIds],
    );
    return rows.map((r) => ({
      fundId: r.fund_id,
      categoryId: r.category_id,
      financialYear: Number(r.financial_year),
      amount: Number(r.amount),
    }));
  }

  /**
   * Money transferred into a fund from an account outside every fund, with
   * no category. A transfer between two halves of a fund, or a rollover from
   * another fund, is not a contribution and is left out.
   */
  private async queryUncategorisedTransfers(
    m: EntityManager,
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<SuperUncategorisedTransfers[]> {
    const rows: { fund_id: string; count: number; amount: string }[] =
      await m.query(
        `WITH ${FUND_ACCOUNTS_CTE}
         SELECT fa.fund_id, COUNT(*)::int AS count, SUM(t.amount)::text AS amount
           FROM transactions t
           JOIN fund_accounts fa ON fa.account_id = t.account_id
           LEFT JOIN transactions other ON other.id = t.linked_transaction_id
          WHERE t.user_id = $1
            AND t.is_transfer = true
            AND t.is_split IS NOT TRUE
            AND t.category_id IS NULL
            AND t.amount > 0
            AND t.transaction_date BETWEEN $2 AND $3
            AND (t.status IS NULL OR t.status <> 'VOID')
            AND (other.account_id IS NULL
                 OR other.account_id NOT IN (SELECT account_id FROM fund_accounts))
          GROUP BY fa.fund_id`,
        [userId, startDate, endDate],
      );
    return rows.map((r) => ({
      fundId: r.fund_id,
      count: Number(r.count),
      amount: Number(r.amount),
    }));
  }
}

/**
 * An investment account that is a fund without a saved row: not a cash half,
 * not closed, and it has traded a Super Fund security. `a` is the accounts
 * alias. A saved row always wins, so the account is never counted twice.
 */
const DETECTED_FUND_PREDICATE = `a.is_closed IS NOT TRUE
  AND NOT EXISTS (
    SELECT 1 FROM superannuation_funds sf WHERE sf.account_id = a.id
  )
  AND ${detectedSuperFundSql("a")}`;

/** Every account of every fund of `$1`: the keyed account and its linked half. */
const FUND_ACCOUNTS_CTE = `detected_funds AS (
  SELECT a.id AS account_id, a.linked_account_id
    FROM accounts a
   WHERE a.user_id = $1 AND ${DETECTED_FUND_PREDICATE}
),
fund_accounts AS (
  SELECT f.id AS fund_id, a.id AS account_id
    FROM superannuation_funds f
    JOIN accounts a ON a.id = f.account_id
   WHERE f.user_id = $1
  UNION
  SELECT f.id, a.linked_account_id
    FROM superannuation_funds f
    JOIN accounts a ON a.id = f.account_id
   WHERE f.user_id = $1 AND a.linked_account_id IS NOT NULL
  UNION
  SELECT d.account_id, d.account_id FROM detected_funds d
  UNION
  SELECT d.account_id, d.linked_account_id
    FROM detected_funds d
   WHERE d.linked_account_id IS NOT NULL
)`;
