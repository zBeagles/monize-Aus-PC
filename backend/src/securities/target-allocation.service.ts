import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, In } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { Account, AccountType } from "../accounts/entities/account.entity";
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
import { AccountHoldings, PortfolioService } from "./portfolio.service";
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

@Injectable()
export class TargetAllocationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly portfolioService: PortfolioService,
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
      const result = await m.getRepository(Account).update(
        { id: accountId, userId, accountType: AccountType.INVESTMENT },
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
      if (!result.affected) {
        throw new NotFoundException(
          tr("errors.securities.accountNotFound", "Account not found"),
        );
      }
    });
    return stored;
  }

  /**
   * Each account's cash and the mix saved on it. A linked pair is described on
   * its brokerage half, which is how the accounts are picked everywhere else.
   */
  private async loadBalances(
    userId: string,
    holdingsByAccount: AccountHoldings[],
    reportingCurrency: string,
  ): Promise<{ balances: AllocationBalance[]; mixes: BalanceMix[] }> {
    const ids = holdingsByAccount.map((a) => a.accountId);
    const accounts =
      ids.length > 0
        ? await withScopedDb(this.dataSource, (m) =>
            m.getRepository(Account).find({ where: { id: In(ids) } }),
          )
        : [];
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const rateCache: FxRateCache = new Map();
    await this.calculationService.primeLiveRates(
      rateCache,
      accounts,
      [],
      reportingCurrency,
    );

    const balances: AllocationBalance[] = [];
    const mixes: BalanceMix[] = [];
    for (const held of holdingsByAccount) {
      // A joint account shared with this reader carries its owner's mix.
      const weightings = byId.get(held.accountId)?.assetWeightings ?? [];
      if (held.cashBalance === 0 && weightings.length === 0) continue;
      balances.push({
        accountId: held.accountId,
        accountName: held.accountName,
        currencyCode: held.currencyCode,
        cashBalance: held.cashBalance,
        slices: weightings.map((w) => ({
          assetClass: w.name,
          targetPercent: Math.round(w.weight * 10000) / 100,
        })),
      });
      if (weightings.length === 0 || held.cashBalance <= 0) continue;
      // An unconvertible balance is already reported through the valuation's
      // missing pairs, which withholds every amount.
      const value = await this.calculationService.convertToDefault(
        held.cashBalance,
        held.currencyCode,
        reportingCurrency,
        rateCache,
      );
      if (value !== null) mixes.push({ value, weightings });
    }
    return { balances, mixes };
  }

  /**
   * The mix of the selected accounts against the saved targets: holdings by
   * the same look-through as the asset-class chart, plus the accounts' cash.
   */
  async getTargetAllocation(
    userId: string,
    accountIds?: string[],
  ): Promise<TargetAllocationResult> {
    const targets = await this.loadTargets(userId);
    const [lookThrough, valuation, currencyCode] = await Promise.all([
      this.sectorWeightingService.getAssetClassWeightings(userId, accountIds),
      this.portfolioService.getPortfolioValuation(userId, accountIds),
      resolveUserDefaultCurrency(this.dataSource, userId),
    ]);
    const places = await reportPlacesOf(this.dataSource, currencyCode);

    const { balances, mixes } = await this.loadBalances(
      userId,
      valuation.holdingsByAccount,
      currencyCode,
    );

    const holdings: AllocationHolding[] = [
      ...lookThrough.items.map((i) => ({
        assetClass: i.assetClassKey ?? i.assetClass,
        value: i.totalValue,
      })),
      ...splitCash(valuation.knownCashValueSubtotal, mixes, places),
      { assetClass: OTHER_CLASS, value: lookThrough.unclassifiedValue },
    ].filter((h) => h.value !== 0);

    const valuationComplete =
      lookThrough.valuationComplete && valuation.totalCashValue !== null;
    const { rows, knownSubtotal } = buildTargetRows(
      holdings,
      targets,
      valuationComplete,
      places,
    );

    return {
      currencyCode,
      targets,
      balances,
      rows,
      totalValue: valuationComplete ? knownSubtotal : null,
      knownSubtotal,
      valuationComplete,
      unpricedSymbols: lookThrough.unpricedSymbols,
      missingRatePairs: [
        ...new Set([
          ...lookThrough.missingRatePairs,
          ...valuation.cashMissingRatePairs,
        ]),
      ].sort(),
      unclassifiedSymbols: lookThrough.unclassifiedSymbols ?? [],
    };
  }
}
