import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import {
  Account,
  AccountSubType,
  AccountType,
} from "../accounts/entities/account.entity";
import { stripBrokerageSuffix } from "../accounts/account-name.util";
import { FxAggregate } from "../common/fx-aggregate";
import { resolveUserDefaultCurrency } from "../common/default-currency.util";
import { reportPlacesOf } from "../common/report-figure";
import { tr } from "../i18n/translate";
import {
  AllocationTarget,
  AssetAllocationTarget,
} from "./entities/asset-allocation-target.entity";
import {
  FxRateCache,
  PortfolioCalculationService,
} from "./portfolio-calculation.service";
import { SectorWeightingService } from "./sector-weighting.service";
import {
  AllocationHolding,
  BalanceMix,
  buildTargetRows,
  OTHER_CLASS,
  splitCash,
  targetClassName,
  TargetAllocationRow,
  targetMixProblem,
} from "./target-allocation.util";

/** An investment account holding cash, and what that cash is invested in. */
export interface AllocationBalance {
  accountId: string;
  accountName: string;
  currencyCode: string;
  cashBalance: number;
  /** Empty when the balance is just cash. */
  slices: AllocationTarget[];
}

export interface TargetAllocationResult {
  balances: AllocationBalance[];
  currencyCode: string;
  targets: AllocationTarget[];
  rows: TargetAllocationRow[];
  /** null while any holding or cash balance is unvalued; see `knownSubtotal`. */
  totalValue: number | null;
  knownSubtotal: number;
  valuationComplete: boolean;
  unpricedSymbols: string[];
  missingRatePairs: string[];
  /** Securities whose value is, wholly or partly, in the "other" bucket. */
  unclassifiedSymbols: string[];
}

// Matches no account.
const NO_ACCOUNT = "00000000-0000-0000-0000-000000000000";

@Injectable()
export class TargetAllocationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly sectorWeightingService: SectorWeightingService,
    private readonly calculationService: PortfolioCalculationService,
  ) {}

  private async loadTargets(userId: string): Promise<AllocationTarget[]> {
    const row = await withScopedDb(this.dataSource, (m) =>
      m.getRepository(AssetAllocationTarget).findOne({ where: { userId } }),
    );
    return row?.targets ?? [];
  }

  async setTargets(
    userId: string,
    targets: AllocationTarget[],
  ): Promise<AllocationTarget[]> {
    const problem = targetMixProblem(targets);
    if (problem === "duplicate") {
      throw new BadRequestException(
        tr(
          "errors.securities.targetAllocationDuplicate",
          "Each asset class can only be listed once",
        ),
      );
    }
    if (problem === "total") {
      throw new BadRequestException(
        tr(
          "errors.securities.targetAllocationTotal",
          "Target percentages must add to 100",
        ),
      );
    }
    const stored = targets.map((t) => ({
      assetClass: targetClassName(t.assetClass),
      targetPercent: t.targetPercent,
    }));
    await withScopedDb(this.dataSource, (m) =>
      m
        .getRepository(AssetAllocationTarget)
        .upsert({ userId, targets: stored }, ["userId"]),
    );
    return stored;
  }

  async setBalanceMix(
    userId: string,
    accountId: string,
    slices: AllocationTarget[],
  ): Promise<AllocationTarget[]> {
    const names = slices.map((s) => targetClassName(s.assetClass));
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
      throw new BadRequestException(
        tr(
          "errors.securities.targetAllocationDuplicate",
          "Each asset class can only be listed once",
        ),
      );
    }
    const total = slices.reduce(
      (sum, s) => sum + Math.round(s.targetPercent * 100),
      0,
    );
    if (total > 10000) {
      throw new BadRequestException(
        tr(
          "errors.securities.balanceMixOver",
          "The asset classes add to more than 100",
        ),
      );
    }
    const stored = slices.map((s, i) => ({
      assetClass: names[i],
      targetPercent: s.targetPercent,
    }));
    await withScopedDb(this.dataSource, async (m) => {
      const account = await m.getRepository(Account).findOne({
        where: { id: accountId, userId, accountType: AccountType.INVESTMENT },
      });
      // A pair's mix lives on its brokerage half; the cash half's is not read.
      if (
        !account ||
        (account.accountSubType === AccountSubType.INVESTMENT_CASH &&
          account.linkedAccountId)
      ) {
        throw new NotFoundException(
          tr("errors.securities.accountNotFound", "Account not found"),
        );
      }
      await m.getRepository(Account).update(
        { id: accountId, userId },
        {
          assetWeightings:
            stored.length > 0
              ? stored.map((s) => ({
                  name: s.assetClass,
                  weight: s.targetPercent / 100,
                }))
              : null,
        },
      );
    });
    return stored;
  }

  /** The selected investment accounts, with the other half of each pair. */
  private async loadAccounts(
    userId: string,
    accountIds?: string[],
  ): Promise<Account[]> {
    const all = await withScopedDb(this.dataSource, (m) =>
      m
        .getRepository(Account)
        .find({ where: { userId, accountType: AccountType.INVESTMENT } }),
    );
    if (!accountIds || accountIds.length === 0) return all;
    const chosen = new Set(accountIds);
    for (const account of all) {
      if (chosen.has(account.id) && account.linkedAccountId) {
        chosen.add(account.linkedAccountId);
      }
    }
    return all.filter((a) => chosen.has(a.id));
  }

  /**
   * The accounts' cash in the reporting currency, and the mix saved on each
   * balance. A linked pair is described on its brokerage half, which is how
   * the accounts are picked everywhere else.
   */
  private async loadCash(
    accounts: Account[],
    reportingCurrency: string,
    rateCache: FxRateCache,
  ): Promise<{
    total: FxAggregate;
    balances: AllocationBalance[];
    mixes: BalanceMix[];
  }> {
    const { cashAccounts, standaloneAccounts } =
      this.calculationService.categoriseAccounts(accounts);
    const holders = [...cashAccounts, ...standaloneAccounts];
    const effective = await this.calculationService.computeEffectiveBalances(
      holders.map((a) => a.id),
    );
    const byId = new Map(accounts.map((a) => [a.id, a]));

    const total = new FxAggregate();
    const balances: AllocationBalance[] = [];
    const mixes: BalanceMix[] = [];
    for (const holder of holders) {
      const balance = effective.get(holder.id) ?? Number(holder.currentBalance);
      const described =
        (holder.linkedAccountId && byId.get(holder.linkedAccountId)) || holder;
      const weightings = described.assetWeightings ?? [];
      if (balance === 0 && weightings.length === 0) continue;
      // An unconvertible balance is recorded as a missing pair, which
      // withholds every amount. Zero needs no rate.
      const value =
        balance === 0
          ? 0
          : await this.calculationService.convertToDefault(
              balance,
              holder.currencyCode,
              reportingCurrency,
              rateCache,
            );
      total.add(value, holder.currencyCode, reportingCurrency);
      balances.push({
        accountId: described.id,
        accountName: stripBrokerageSuffix(described.name),
        currencyCode: holder.currencyCode,
        cashBalance: balance,
        slices: weightings.map((w) => ({
          assetClass: w.name,
          targetPercent: Math.round(w.weight * 10000) / 100,
        })),
      });
      if (value !== null) mixes.push({ value, weightings });
    }
    return { total, balances, mixes };
  }

  /**
   * The mix of the selected accounts against the saved targets: holdings by
   * the same look-through as the asset-class chart, plus the accounts' cash,
   * all at one set of rates.
   */
  async getTargetAllocation(
    userId: string,
    accountIds?: string[],
  ): Promise<TargetAllocationResult> {
    const targets = await this.loadTargets(userId);
    const accounts = await this.loadAccounts(userId, accountIds);
    // An empty list means "all" to the look-through, so no match must not be
    // passed on as one.
    const ids = accounts.length > 0 ? accounts.map((a) => a.id) : [NO_ACCOUNT];
    const currencyCode = await resolveUserDefaultCurrency(
      this.dataSource,
      userId,
    );
    const rateCache: FxRateCache = new Map();
    await this.calculationService.primeLiveRates(
      rateCache,
      accounts,
      this.calculationService.categoriseAccounts(accounts).holdingsAccountIds,
      currencyCode,
    );
    const lookThrough =
      await this.sectorWeightingService.getAssetClassWeightings(
        userId,
        ids,
        undefined,
        rateCache,
      );
    const places = await reportPlacesOf(this.dataSource, currencyCode);
    const cash = await this.loadCash(accounts, currencyCode, rateCache);

    const holdings: AllocationHolding[] = [
      ...lookThrough.items.map((i) => ({
        assetClass: i.assetClassKey ?? i.assetClass,
        value: i.totalValue,
      })),
      ...splitCash(cash.total.knownSubtotalAt(places), cash.mixes, places),
      { assetClass: OTHER_CLASS, value: lookThrough.unclassifiedValue },
    ].filter((h) => h.value !== 0);

    const valuationComplete =
      lookThrough.valuationComplete && cash.total.isComplete;
    const { rows, knownSubtotal } = buildTargetRows(
      holdings,
      targets,
      valuationComplete,
      places,
    );

    return {
      currencyCode,
      targets,
      balances: cash.balances,
      rows,
      totalValue: valuationComplete ? knownSubtotal : null,
      knownSubtotal,
      valuationComplete,
      unpricedSymbols: lookThrough.unpricedSymbols,
      missingRatePairs: [
        ...new Set([
          ...lookThrough.missingRatePairs,
          ...cash.total.missingPairs,
        ]),
      ].sort(),
      unclassifiedSymbols: lookThrough.unclassifiedSymbols ?? [],
    };
  }
}
