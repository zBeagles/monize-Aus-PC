import { roundMoney, sumMoney } from "../common/round.util";
import { AllocationTarget } from "./entities/asset-allocation-target.entity";
import {
  AssetClassKey,
  canonicalAssetClassKey,
  isOtherAllocationName,
  normalizeAssetName,
} from "./security-enums";

/** The bucket for value no asset class is known for. */
export const OTHER_CLASS = "other";

export interface AllocationHolding {
  /** A canonical key, "other", or the owner's own class name. */
  assetClass: string;
  value: number;
}

export interface TargetAllocationRow {
  assetClass: string;
  /** The canonical class, for the UI to translate; null for "other" and custom names. */
  assetClassKey: AssetClassKey | null;
  isOther: boolean;
  currentValue: number;
  /** Share of `knownSubtotal`; null when there is nothing to take a share of. */
  currentPercent: number | null;
  /** Null when no targets are saved. */
  targetPercent: number | null;
  targetValue: number | null;
  /** Positive buys, negative sells. Null when it cannot be worked out. */
  tradeValue: number | null;
}

/** The one spelling a class is stored and matched under. */
export function targetClassName(name: string): string {
  if (isOtherAllocationName(name)) return OTHER_CLASS;
  return canonicalAssetClassKey(name) ?? normalizeAssetName(name);
}

const matchKey = (name: string): string => targetClassName(name).toLowerCase();

/** Hundredths of a percent, so shares are added without float drift. */
const basisPoints = (percent: number): number => Math.round(percent * 100);

/**
 * Why a submitted mix is refused, or null. An empty mix is allowed: it clears
 * the targets.
 */
export function targetMixProblem(
  targets: AllocationTarget[],
): "duplicate" | "total" | null {
  if (targets.length === 0) return null;
  const names = targets.map((t) => matchKey(t.assetClass));
  if (new Set(names).size !== names.length) return "duplicate";
  const total = targets.reduce(
    (sum, t) => sum + basisPoints(t.targetPercent),
    0,
  );
  return total === 10000 ? null : "total";
}

/**
 * Current mix against the target mix (docs/specs/target-allocation.md). A class
 * held with no target has a target of zero; a target held by nothing is bought
 * in full. Trades are withheld unless every holding and cash balance is valued,
 * because an unknown value changes every amount. Rounding is settled on the
 * largest target so buys and sells cancel.
 */
export function buildTargetRows(
  holdings: AllocationHolding[],
  targets: AllocationTarget[],
  valuationComplete: boolean,
  places: number,
): { rows: TargetAllocationRow[]; knownSubtotal: number } {
  const current = new Map<string, { name: string; values: number[] }>();
  for (const h of holdings) {
    const key = matchKey(h.assetClass);
    const entry = current.get(key) ?? {
      name: targetClassName(h.assetClass),
      values: [],
    };
    entry.values.push(h.value);
    current.set(key, entry);
  }
  const wanted = new Map(targets.map((t) => [matchKey(t.assetClass), t]));

  const knownSubtotal = roundMoney(
    sumMoney(holdings.map((h) => h.value)),
    places,
  );
  const hasShare = knownSubtotal > 0;
  const canTrade = valuationComplete && hasShare && targets.length > 0;

  const keys = [...new Set([...wanted.keys(), ...current.keys()])];
  const base = keys.map((key) => {
    const held = current.get(key);
    const target = wanted.get(key);
    const name = target
      ? targetClassName(target.assetClass)
      : (held?.name ?? key);
    const currentValue = roundMoney(sumMoney(held?.values ?? []), places);
    const targetPercent =
      targets.length > 0 ? (target?.targetPercent ?? 0) : null;
    return {
      assetClass: name,
      assetClassKey: canonicalAssetClassKey(name),
      isOther: name === OTHER_CLASS,
      currentValue,
      currentPercent: hasShare
        ? Math.round((currentValue / knownSubtotal) * 10000) / 100
        : null,
      targetPercent,
      targetValue:
        canTrade && targetPercent !== null
          ? roundMoney(
              (knownSubtotal * basisPoints(targetPercent)) / 10000,
              places,
            )
          : null,
    };
  });

  if (canTrade) {
    const residual = roundMoney(
      knownSubtotal - sumMoney(base.map((r) => r.targetValue ?? 0)),
      places,
    );
    const largest = base.reduce((a, b) =>
      (b.targetPercent ?? 0) > (a.targetPercent ?? 0) ? b : a,
    );
    if (residual !== 0 && largest.targetValue !== null) {
      largest.targetValue = roundMoney(largest.targetValue + residual, places);
    }
  }

  const rows = base
    .map((r) => ({
      ...r,
      tradeValue:
        r.targetValue === null
          ? null
          : roundMoney(r.targetValue - r.currentValue, places),
    }))
    .sort(
      (a, b) =>
        (b.targetPercent ?? 0) - (a.targetPercent ?? 0) ||
        b.currentValue - a.currentValue ||
        a.assetClass.localeCompare(b.assetClass),
    );
  return { rows, knownSubtotal };
}

/** An investment account's cash balance, already in the reporting currency. */
export interface BalanceMix {
  value: number;
  weightings: { name: string; weight: number }[];
}

/**
 * The cash of the selected accounts, spread over what each balance is said to
 * be invested in. A share nobody described, and a negative balance (money
 * owed, not an investment), stay cash.
 */
export function splitCash(
  totalCash: number,
  balances: BalanceMix[],
  places: number,
): AllocationHolding[] {
  const moved = balances
    .filter((b) => b.value > 0)
    .flatMap((b) =>
      b.weightings.map((w) => ({
        assetClass: w.name,
        value: roundMoney(b.value * w.weight, places),
      })),
    );
  const cash = roundMoney(
    totalCash - sumMoney(moved.map((m) => m.value)),
    places,
  );
  return [...moved, { assetClass: "cash", value: cash }];
}
