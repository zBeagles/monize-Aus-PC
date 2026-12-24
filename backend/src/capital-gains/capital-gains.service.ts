import { Injectable, NotFoundException } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { TaxRecurringReportsService } from "../built-in-reports/tax-recurring-reports.service";
import {
  applyTaxMemberShare,
  taxMemberShare,
  type TaxMemberScope,
} from "../built-in-reports/tax-member-share";
import { superFundAccountExclusionSql } from "../common/asset-value-change-filter.util";
import { withScopedDb } from "../common/db/scoped-db";
import { todayYMD } from "../common/date-utils";
import { financialYearOf } from "../common/financial-year.util";
import { roundMoney, sumMoney } from "../common/round.util";
import { HouseholdMember } from "../household-members/entities/household-member.entity";
import { assertHouseholdMemberOwned } from "../household-members/household-member-owned";
import { tr } from "../i18n/translate";
import {
  InvestmentAction,
  InvestmentTransaction,
} from "../securities/entities/investment-transaction.entity";
import {
  acquisitionCost,
  baseInvestmentAction,
} from "../securities/investment-replay.util";
import { PortfolioCalculationService } from "../securities/portfolio-calculation.service";
import type { ReplayStep } from "../securities/position-basis-replay";
import {
  CgtDisposal,
  CgtRow,
  CgtSaleMethod,
  disposalTotal,
  foldCgtParcels,
} from "./cgt-parcels";
import {
  cgtAmounts,
  FIRST_CGT_YEAR,
  LAST_CGT_YEAR,
  netCapitalGain,
  statementGains,
} from "./cgt-year";
import {
  CapitalGainsDisposal,
  CapitalGainsGap,
  CapitalGainsResponse,
  CapitalGainsSettings,
  CapitalGainsSummary,
  CapitalGainsUnavailableStatus,
} from "./capital-gains.types";

const TAX_CURRENCY = "AUD";
const TAX_YEAR_START_MONTH = 7;

/** A year's statement gains for one person. */
interface StatementYear {
  otherGains: number;
  discountGains: number;
  /** The sum of 18A, which the Tax Summary counts as income. */
  net: number;
  missingCurrencies: string[];
}

const NO_STATEMENTS: StatementYear = {
  otherGains: 0,
  discountGains: 0,
  net: 0,
  missingCurrencies: [],
};

function settingsFrom(stored: unknown): CapitalGainsSettings {
  const value = (stored ?? {}) as Partial<CapitalGainsSettings>;
  return {
    openingLosses: value.openingLosses ?? [],
    saleMethods: value.saleMethods ?? [],
  };
}

/** A ledger row and what the shared replay made of it, for the parcel fold. */
export function cgtRow(
  tx: InvestmentTransaction,
  step: ReplayStep | undefined,
  taxpayer: string,
): CgtRow {
  const action = baseInvestmentAction(tx.action);
  const paidBack = step?.disposal?.proceeds ?? null;
  return {
    id: tx.id,
    date: tx.transactionDate,
    financialYear: financialYearOf(tx.transactionDate, TAX_YEAR_START_MONTH),
    accountId: tx.accountId,
    taxpayer,
    securityId: tx.securityId as string,
    action,
    quantity: Math.abs(Number(tx.quantity) || 0),
    linkedTransactionId: tx.linkedTransactionId ?? null,
    cost: step?.acquired ?? null,
    proceeds: action === InvestmentAction.SELL ? paidBack : null,
    adjustment:
      action === InvestmentAction.RETURN_OF_CAPITAL
        ? paidBack === null
          ? null
          : -paidBack
        : (step?.adjustment ?? null),
    gap: acquisitionCost(tx) === null ? "unknownCost" : "unknownRate",
  };
}

/**
 * The net capital gain of one person and year from the investment ledger
 * (docs/specs/capital-gains-tax.md). Owner-only.
 */
@Injectable()
export class CapitalGainsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly portfolio: PortfolioCalculationService,
    private readonly taxReports: TaxRecurringReportsService,
  ) {}

  async getYear(
    userId: string,
    year?: number,
    memberId?: string,
  ): Promise<CapitalGainsResponse> {
    // Names the year, and says which currency and year start it is in; refuses
    // a member that is not the caller's.
    const taxYear = await this.taxReports.getTaxSummary(userId, year, memberId);
    const financialYear = taxYear.financialYear;
    const member = memberId ?? null;
    const context = await this.readContext(userId);
    const statedFor = (id: string | null) => {
      const loss = context.settings.openingLosses.find(
        (o) => o.memberId === id,
      );
      return loss
        ? { financialYear: loss.financialYear, amount: loss.amount }
        : null;
    };
    const openingLoss = statedFor(member);
    const base = {
      financialYear,
      startDate: taxYear.startDate,
      endDate: taxYear.endDate,
      householdMemberId: member,
      openingLoss,
      unassignedOpeningLoss: member && !openingLoss ? statedFor(null) : null,
    };
    const status = this.statusOf(taxYear, member, context.memberCount);
    if (status) {
      return {
        ...base,
        disposals: [],
        gaps: [],
        unknownPriorYears: [],
        missingCurrencies: [],
        summary: null,
        unavailable: status,
      };
    }

    const scope: TaxMemberScope | null = member
      ? { memberId: member, memberCount: context.memberCount }
      : null;
    const { disposals, missingPairs } = await this.disposals(
      userId,
      taxYear.endDate,
      scope,
      context,
    );

    // Losses run from the stated year, or from the first year with anything.
    const stated =
      openingLoss && openingLoss.financialYear <= financialYear
        ? openingLoss
        : null;
    const firstRecorded = Math.min(
      financialYear,
      ...disposals.map((d) => financialYearOf(d.date, TAX_YEAR_START_MONTH)),
      ...context.statementYears,
    );
    const from =
      stated?.financialYear ?? Math.max(FIRST_CGT_YEAR, firstRecorded);

    let carried = stated?.amount ?? 0;
    // A capital loss never expires, so one from before the first year is owed too.
    const lossBeforeFirst =
      !stated &&
      disposals.some(
        (d) =>
          financialYearOf(d.date, TAX_YEAR_START_MONTH) < FIRST_CGT_YEAR &&
          (d.gain === null || d.parcels.some((p) => (p.gain ?? 0) < 0)),
      );
    const unknownPriorYears: number[] = lossBeforeFirst
      ? [FIRST_CGT_YEAR - 1]
      : [];
    const missingCurrencies = new Set<string>();
    let summary: CapitalGainsSummary | null = null;
    for (let fy = from; fy <= financialYear; fy++) {
      const ofYear = disposals.filter(
        (d) => financialYearOf(d.date, TAX_YEAR_START_MONTH) === fy,
      );
      const statements = context.statementYears.includes(fy)
        ? await this.statementsOf(userId, fy, memberId)
        : NO_STATEMENTS;
      statements.missingCurrencies.forEach((c) => missingCurrencies.add(c));
      const parcels = ofYear.flatMap((d) => d.parcels);
      const known = parcels.filter((p) => p.gap === null && p.gain !== null);
      const amounts = cgtAmounts(
        known.map((p) => ({
          gain: p.gain as number,
          discountable: p.discountable,
        })),
      );
      const result = netCapitalGain(
        {
          otherGains: sumMoney([amounts.otherGains, statements.otherGains], 2),
          discountGains: sumMoney(
            [amounts.discountGains, statements.discountGains],
            2,
          ),
          losses: amounts.losses,
        },
        carried,
      );
      carried = result.lossesCarriedForward;
      const complete =
        known.length === parcels.length &&
        statements.missingCurrencies.length === 0;
      if (fy < financialYear) {
        if (!complete) unknownPriorYears.push(fy);
        continue;
      }
      const trusted = complete && unknownPriorYears.length === 0;
      summary = {
        ...result,
        netCapitalGain: trusted ? result.netCapitalGain : null,
        knownNetCapitalGain: result.netCapitalGain,
        statementOtherGains: statements.otherGains,
        statementDiscountGains: statements.discountGains,
        netGainBeyondStatements: trusted
          ? sumMoney([result.netCapitalGain, -statements.net], 2)
          : null,
      };
    }

    const current = disposals.filter(
      (d) => d.date >= taxYear.startDate && d.date <= taxYear.endDate,
    );
    return {
      ...base,
      disposals: current,
      gaps: this.gapsOf(current, missingPairs),
      unknownPriorYears,
      missingCurrencies: [...missingCurrencies],
      summary,
      unavailable: null,
    };
  }

  /** State, or clear, the losses a person carried into a year. */
  async setOpeningLoss(
    userId: string,
    financialYear: number,
    amount: number | null,
    memberId?: string,
  ): Promise<void> {
    const member = memberId ?? null;
    await this.updateSettings(userId, async (m, settings) => {
      await assertHouseholdMemberOwned(m, userId, memberId);
      // Stating a person's loss settles one entered before there were people.
      const others = settings.openingLosses.filter(
        (o) =>
          o.memberId !== member && !(amount !== null && o.memberId === null),
      );
      return {
        ...settings,
        openingLosses:
          amount === null
            ? others
            : [...others, { memberId: member, financialYear, amount }],
      };
    });
  }

  /** Choose which parcels a sale is matched to. */
  async setSaleMethod(
    userId: string,
    transactionId: string,
    method: CgtSaleMethod,
  ): Promise<void> {
    await this.updateSettings(userId, async (m, settings) => {
      // includes VOID: a record read -- the choice is the row's, and a VOID
      // sale's is unused until the row is restored.
      const sale = await m
        .getRepository(InvestmentTransaction)
        .findOne({ where: { id: transactionId, userId } });
      if (
        !sale ||
        baseInvestmentAction(sale.action) !== InvestmentAction.SELL
      ) {
        throw new NotFoundException(
          tr("errors.capitalGains.saleNotFound", "Sale not found"),
        );
      }
      const others = settings.saleMethods.filter(
        (s) => s.transactionId !== transactionId,
      );
      return {
        ...settings,
        // First in, first out is what a sale with no entry uses.
        saleMethods:
          method === "fifo" ? others : [...others, { transactionId, method }],
      };
    });
  }

  /** Read, change and write the settings under the preference row's lock. */
  private async updateSettings(
    userId: string,
    change: (
      m: EntityManager,
      settings: CapitalGainsSettings,
    ) => Promise<CapitalGainsSettings>,
  ): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      await m.query(
        `INSERT INTO user_preferences (user_id) VALUES ($1)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId],
      );
      const rows: Array<{ capital_gains_settings: unknown }> = await m.query(
        `SELECT capital_gains_settings FROM user_preferences
          WHERE user_id = $1 FOR UPDATE`,
        [userId],
      );
      const next = await change(
        m,
        settingsFrom(rows[0]?.capital_gains_settings),
      );
      await m.query(
        `UPDATE user_preferences SET capital_gains_settings = $2::jsonb
          WHERE user_id = $1`,
        [userId, JSON.stringify(next)],
      );
    });
  }

  private async readContext(userId: string) {
    return withScopedDb(this.dataSource, async (m) => {
      const preferences: Array<{ capital_gains_settings: unknown }> =
        await m.query(
          "SELECT capital_gains_settings FROM user_preferences WHERE user_id = $1",
          [userId],
        );
      const memberCount = await m
        .getRepository(HouseholdMember)
        .count({ where: { userId } });
      const superAccounts: Array<{ id: string }> = await m.query(
        `SELECT a.id FROM accounts a
          WHERE a.user_id = $1
            AND NOT ${superFundAccountExclusionSql("a.user_id", "a.id")}`,
        [userId],
      );
      const years: Array<{ financial_year: number }> = await m.query(
        `SELECT DISTINCT financial_year FROM investment_tax_statements
          WHERE user_id = $1`,
        [userId],
      );
      return {
        settings: settingsFrom(preferences[0]?.capital_gains_settings),
        memberCount,
        superAccountIds: new Set(superAccounts.map((a) => a.id)),
        statementYears: years.map((y) => Number(y.financial_year)),
      };
    });
  }

  private statusOf(
    taxYear: {
      financialYear: number;
      financialYearStartMonth: number;
      currency: string;
      startDate: string;
    },
    member: string | null,
    memberCount: number,
  ): CapitalGainsUnavailableStatus | null {
    if (taxYear.financialYearStartMonth !== TAX_YEAR_START_MONTH) {
      return "financialYearNotJuly";
    }
    if (
      taxYear.financialYear < FIRST_CGT_YEAR ||
      taxYear.financialYear > LAST_CGT_YEAR
    ) {
      return "unsupportedYear";
    }
    if (taxYear.currency !== TAX_CURRENCY) return "currencyNotAud";
    if (memberCount > 0 && !member) return "choosePerson";
    return todayYMD() < taxYear.startDate ? "notStarted" : null;
  }

  /** The person's disposals to `endDate`, outside super, their share applied. */
  private async disposals(
    userId: string,
    endDate: string,
    scope: TaxMemberScope | null,
    context: {
      settings: CapitalGainsSettings;
      superAccountIds: Set<string>;
      memberCount: number;
    },
  ) {
    const { rows, missingPairs } = await this.portfolio.replayInCurrency(
      userId,
      TAX_CURRENCY,
      endDate,
    );
    const held = rows.filter(({ tx }) => tx.securityId);
    const methods = new Map(
      context.settings.saleMethods.map((s) => [s.transactionId, s.method]),
    );
    const sample = new Map<string, InvestmentTransaction>();
    for (const { tx } of held) {
      const key = `${tx.accountId}:${tx.securityId}`;
      if (!sample.has(key)) sample.set(key, tx);
    }
    // With one person or none, an account with no owner is that person's.
    const taxpayerOf = (tx: InvestmentTransaction): string =>
      context.superAccountIds.has(tx.accountId)
        ? "super"
        : context.memberCount > 1
          ? (tx.account?.householdMemberId ?? "joint")
          : "owner";
    const disposals = foldCgtParcels(
      held.map(({ tx, step }) => cgtRow(tx, step, taxpayerOf(tx))),
      (id) => methods.get(id) ?? "fifo",
    )
      .filter((d) => !context.superAccountIds.has(d.accountId))
      .map((d) => {
        const tx = sample.get(`${d.accountId}:${d.securityId}`)!;
        return this.withShare(
          d,
          tx,
          taxMemberShare(tx.account?.householdMemberId, scope),
        );
      })
      .filter((d) => d.share > 0);
    return { disposals, missingPairs };
  }

  private withShare(
    disposal: CgtDisposal,
    tx: InvestmentTransaction,
    share: number,
  ): CapitalGainsDisposal {
    const part = (value: number | null) =>
      value === null ? null : roundMoney(applyTaxMemberShare(value, share), 2);
    const parcels = disposal.parcels.map((parcel) => {
      const proceeds = part(parcel.proceeds);
      const cost = part(parcel.cost);
      return {
        ...parcel,
        quantity: parcel.quantity * share,
        proceeds,
        cost,
        // From the rounded parts, so each line shown adds up.
        gain:
          parcel.gain === null || proceeds === null || cost === null
            ? null
            : roundMoney(proceeds - cost, 2),
      };
    });
    const shared = { ...disposal, parcels };
    return {
      transactionId: disposal.transactionId,
      date: disposal.date,
      kind: disposal.kind,
      accountId: disposal.accountId,
      accountName: tx.account?.name ?? null,
      securityId: disposal.securityId,
      symbol: tx.security?.symbol ?? null,
      securityName: tx.security?.name ?? null,
      method: disposal.method,
      share,
      quantity: parcels.reduce((sum, p) => sum + p.quantity, 0),
      proceeds: disposalTotal(shared, "proceeds"),
      cost: disposalTotal(shared, "cost"),
      gain: disposalTotal(shared, "gain"),
      parcels,
    };
  }

  /** Each holding and reason once, with the pairs to add a rate for. */
  private gapsOf(
    disposals: readonly CapitalGainsDisposal[],
    missingPairs: (accountId: string, securityId: string) => string[],
  ): CapitalGainsGap[] {
    const gaps = new Map<string, CapitalGainsGap>();
    for (const d of disposals) {
      for (const { gap } of d.parcels) {
        if (gap === null) continue;
        gaps.set(`${d.accountId}:${d.securityId}:${gap}`, {
          securityId: d.securityId,
          symbol: d.symbol,
          securityName: d.securityName,
          accountName: d.accountName,
          reason: gap,
          pairs:
            gap === "unknownRate"
              ? missingPairs(d.accountId, d.securityId)
              : [],
        });
      }
    }
    return [...gaps.values()];
  }

  /** The year's statement gains, by the Tax Summary's own sums. */
  private async statementsOf(
    userId: string,
    year: number,
    memberId?: string,
  ): Promise<StatementYear> {
    const { taxStatements, missingCurrencies } =
      await this.taxReports.getTaxSummary(userId, year, memberId);
    // One statement at a time: a statement with no 18H says nothing about
    // another's discounted part.
    const parts = taxStatements.capitalGains.map((s) =>
      statementGains(s.total, s.net),
    );
    return {
      otherGains: sumMoney(
        parts.map((p) => p.otherGains),
        2,
      ),
      discountGains: sumMoney(
        parts.map((p) => p.discountGains),
        2,
      ),
      net: taxStatements.figures.netCapitalGain ?? 0,
      missingCurrencies: taxStatements.complete ? [] : missingCurrencies,
    };
  }
}
