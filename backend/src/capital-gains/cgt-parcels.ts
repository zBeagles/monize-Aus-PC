import { addMonthsClamped } from "../common/recurrence";
import { roundMoney, sumMoney } from "../common/round.util";
import { InvestmentAction } from "../securities/entities/investment-transaction.entity";
import {
  applyActionToQuantity,
  HOLDING_QUANTITY_EPSILON,
} from "../securities/investment-replay.util";
import { CGT_REFORM_DATE, indexationFactor } from "./cgt-indexation";

/**
 * The parcel fold (docs/specs/capital-gains-tax.md sections 2 and 3): every
 * purchase keeps its own date and cost, and a sale names the parcels it drew
 * on. Amounts arrive already in AUD from `replayPositionBasis`.
 */

export const CGT_SALE_METHODS = ["fifo", "lowestGain"] as const;
export type CgtSaleMethod = (typeof CGT_SALE_METHODS)[number];

/** Why a parcel's gain cannot be stated. */
export type CgtGap =
  | "unknownCost"
  | "unknownRate"
  | "unknownPurchaseDate"
  | "unitsNotRecorded"
  /** Moved to or from another taxpayer: a sale at a value nobody recorded. */
  | "changedOwner"
  /** A cost base decrease for a holding with no units it could belong to. */
  | "noUnits"
  /** Held through 30 June 2027 with no market value on that day. */
  | "unknownValue"
  /** A gain to be indexed with no CPI number for one of its quarters. */
  | "unknownCpi";

/** What the rules from 1 July 2027 need that the ledger does not hold. */
export interface CgtReform {
  /** AUD a unit of the security was worth on 30 June 2027. */
  unitValue: (securityId: string) => number | null;
  /** Why there is no value, where it is not simply a missing price. */
  valueGap?: (securityId: string) => CgtGap;
  cpiOf: (quarter: string) => number | null;
}

const NO_REFORM_FIGURES: CgtReform = {
  unitValue: () => null,
  cpiOf: () => null,
};

/** What a parcel held through 30 June 2027 had before it was revalued. */
interface BeforeReform {
  cost: number | null;
  /** Its market value then, which is its cost from 1 July 2027. */
  value: number | null;
  gap: CgtGap | null;
  /** Why `value` is null. */
  valueGap: CgtGap;
}

/** One ledger row, in replay order, with its amounts in AUD. */
export interface CgtRow {
  id: string;
  date: string;
  financialYear: number;
  accountId: string;
  /** Who is taxed on the account: a person, the household, or a super fund. */
  taxpayer: string;
  securityId: string;
  /** The base action (`baseInvestmentAction`). */
  action: InvestmentAction | string;
  /** Units, or a split's ratio. */
  quantity: number;
  /** On a transfer in, the transfer out it pairs with. */
  linkedTransactionId: string | null;
  /** An acquisition's cost, or null when `gap` says why it is unknown. */
  cost: number | null;
  /** A sale's proceeds, net of brokerage, or null with no usable rate. */
  proceeds: number | null;
  /** A cost base movement: negative lowers it. Null with no usable rate. */
  adjustment: number | null;
  gap: CgtGap | null;
}

interface Parcel {
  acquiredOn: string;
  /** The true purchase date is unknown, and no later than `acquiredOn`. */
  dateIsLatest: boolean;
  quantity: number;
  cost: number | null;
  gap: CgtGap | null;
  /** The accounts these units left by a transfer, and in which year. */
  left: readonly { accountId: string; financialYear: number }[];
  before?: BeforeReform;
}

/** The units a disposal took from one parcel. */
export interface CgtDisposalParcel {
  acquiredOn: string | null;
  quantity: number;
  proceeds: number | null;
  cost: number | null;
  gain: number | null;
  /** Held for 12 months, so the discount applies to a gain. */
  discountable: boolean;
  gap: CgtGap | null;
  /**
   * On a disposal from 1 July 2027: the part of the gain up to that day, or
   * from it. A `beforeReform` line repeats the units and states their value on
   * 30 June 2027 as its proceeds.
   */
  period?: "beforeReform" | "afterReform";
}

export interface CgtDisposal {
  transactionId: string;
  date: string;
  financialYear: number;
  accountId: string;
  securityId: string;
  /** `costBase`: what a cost base decrease paid beyond a parcel's cost. */
  kind: "sale" | "costBase" | "ownerChange";
  method: CgtSaleMethod | null;
  parcels: CgtDisposalParcel[];
}

/** Sold units, still open to a cost base adjustment for the year of the sale. */
interface SoldParcel {
  line: CgtDisposalParcel;
  /** The units as later splits count them. */
  units: number;
  financialYear: number;
  left: Parcel["left"];
  /** The unindexed cost, and the factor that indexes it (1 for none). */
  cost: number | null;
  factor: number | null;
}

interface Position {
  parcels: Parcel[];
  /** Units sold before the ledger shows them bought. */
  short: number;
  sales: CgtDisposal[];
  sold: SoldParcel[];
}

const CENTS = 2;
const cents = (value: number): number => roundMoney(value, CENTS);

/** Sold after 12 full months, leaving out the days of purchase and sale (CGT-2). */
export function heldTwelveMonths(acquiredOn: string, soldOn: string): boolean {
  const anniversary = addMonthsClamped(acquiredOn, 12);
  // Twelve months from 1 March end on 29 February in a leap year.
  const leapEnd = `${anniversary.slice(0, 4)}-02-29`;
  const last =
    acquiredOn.endsWith("-02-28") && addMonthsClamped(leapEnd, 0) === leapEnd
      ? leapEnd
      : anniversary;
  return soldOn > last;
}

/** `total` shared by weight to the cent; the last share takes the remainder. */
export function shareByWeight(
  total: number,
  weights: readonly number[],
): number[] {
  const all = weights.reduce((sum, weight) => sum + weight, 0);
  let left = cents(total);
  return weights.map((weight, index) => {
    const share =
      index === weights.length - 1
        ? left
        : all > 0
          ? cents((total * weight) / all)
          : 0;
    left = cents(left - share);
    return share;
  });
}

function byAge(parcels: readonly Parcel[]): Parcel[] {
  return [...parcels].sort((a, b) =>
    a.acquiredOn === b.acquiredOn ? 0 : a.acquiredOn < b.acquiredOn ? -1 : 1,
  );
}

/** Smallest taxable gain a unit first; unknown costs last; ties oldest first. */
function byTaxableGain(
  parcels: readonly Parcel[],
  unitPrice: number,
  soldOn: string,
  reform: CgtReform,
): Parcel[] {
  const taxable = (parcel: Parcel): number => {
    const before = parcel.before;
    if (
      parcel.cost === null ||
      (before && (before.cost === null || before.value === null))
    ) {
      return Number.POSITIVE_INFINITY;
    }
    const gain = unitPrice - parcel.cost / parcel.quantity;
    const held = heldTwelveMonths(parcel.acquiredOn, soldOn);
    const halved = (value: number) => (value > 0 && held ? value / 2 : value);
    if (soldOn < CGT_REFORM_DATE) return roundMoney(halved(gain), 8);
    // From 1 July 2027: the part up to that day halved, and the rest as the
    // sale will state it, indexed. With no CPI number it ranks unindexed.
    const earlier = before
      ? halved(
          ((before.value as number) - (before.cost as number)) /
            parcel.quantity,
        )
      : 0;
    const later = indexed(
      cents(parcel.cost),
      cents(unitPrice * parcel.quantity),
      factorFor(parcel, soldOn, reform),
    );
    return roundMoney(
      earlier + (later ? later.gain / parcel.quantity : gain),
      8,
    );
  };
  const ranked = byAge(parcels).map((parcel) => ({
    parcel,
    taxable: taxable(parcel),
  }));
  ranked.sort((a, b) =>
    a.taxable === b.taxable ? 0 : a.taxable < b.taxable ? -1 : 1,
  );
  return ranked.map((entry) => entry.parcel);
}

/** The part of a parcel's pre-reform figures that goes with `units` of it. */
function splitBefore(
  parcel: Parcel,
  units: number,
  all: boolean,
): BeforeReform | undefined {
  const before = parcel.before;
  if (!before) return undefined;
  if (all) return { ...before };
  const part = (value: number | null) =>
    value === null ? null : cents((value * units) / parcel.quantity);
  const taken = {
    ...before,
    cost: part(before.cost),
    value: part(before.value),
  };
  const kept = (value: number | null, gone: number | null) =>
    value === null ? null : roundMoney(value - (gone as number), 8);
  before.cost = kept(before.cost, taken.cost);
  before.value = kept(before.value, taken.value);
  return taken;
}

/** Take `quantity` units off `ordered`; what they could not supply is `missing`. */
function take(
  position: Position,
  ordered: readonly Parcel[],
  quantity: number,
): { taken: Parcel[]; missing: number } {
  let left = quantity;
  const taken: Parcel[] = [];
  for (const parcel of ordered) {
    if (left <= HOLDING_QUANTITY_EPSILON) break;
    const all = parcel.quantity <= left + HOLDING_QUANTITY_EPSILON;
    const units = all ? parcel.quantity : left;
    const cost =
      parcel.cost === null
        ? null
        : all
          ? parcel.cost
          : cents((parcel.cost * units) / parcel.quantity);
    taken.push({
      ...parcel,
      quantity: units,
      cost,
      before: splitBefore(parcel, units, all),
    });
    parcel.quantity = all ? 0 : parcel.quantity - units;
    if (parcel.cost !== null && cost !== null) {
      parcel.cost = roundMoney(parcel.cost - cost, 8);
    }
    left -= units;
  }
  position.parcels = position.parcels.filter(
    (parcel) => parcel.quantity > HOLDING_QUANTITY_EPSILON,
  );
  return { taken, missing: left > HOLDING_QUANTITY_EPSILON ? left : 0 };
}

/** Add a parcel, after covering units already sold before they were recorded. */
function add(position: Position, parcel: Parcel): void {
  const covered = Math.min(position.short, parcel.quantity);
  position.short -= covered;
  const kept = parcel.quantity - covered;
  if (kept <= HOLDING_QUANTITY_EPSILON) return;
  position.parcels.push({
    ...parcel,
    quantity: kept,
    cost: parcel.cost === null ? null : (parcel.cost * kept) / parcel.quantity,
    before: parcel.before && {
      ...parcel.before,
      cost:
        parcel.before.cost === null
          ? null
          : (parcel.before.cost * kept) / parcel.quantity,
      value:
        parcel.before.value === null
          ? null
          : (parcel.before.value * kept) / parcel.quantity,
    },
  });
}

/** A cost indexed by `factor`: indexation can end a gain, never make a loss. */
function indexed(
  cost: number,
  proceeds: number,
  factor: number | null,
): { cost: number; gain: number } | null {
  if (proceeds <= cost) return { cost, gain: cents(proceeds - cost) };
  if (factor === null) return null;
  const raised = Math.min(proceeds, cents(cost * factor));
  return { cost: raised, gain: cents(proceeds - raised) };
}

/** An unknown purchase date only matters where it decides 12 months. */
function dateDecides(parcel: Parcel, soldOn: string, gain: number | null) {
  return (
    parcel.dateIsLatest &&
    !heldTwelveMonths(parcel.acquiredOn, soldOn) &&
    gain !== null &&
    gain > 0
  );
}

/**
 * Recorded as arriving from 1 July 2027 with no purchase date, so it may have
 * been held on 30 June 2027, and its CPI quarter is not known either way.
 */
function undatedSinceReform(parcel: Parcel): boolean {
  return (
    parcel.dateIsLatest &&
    !parcel.before &&
    parcel.acquiredOn >= CGT_REFORM_DATE
  );
}

function saleParcel(
  parcel: Parcel,
  proceeds: number | null,
  soldOn: string,
  factor: number | null,
): CgtDisposalParcel {
  const reform = soldOn >= CGT_REFORM_DATE;
  const raw = parcel.cost === null ? null : cents(parcel.cost);
  const figures =
    raw === null || proceeds === null ? null : indexed(raw, proceeds, factor);
  const gap =
    parcel.gap ??
    (proceeds === null
      ? "unknownRate"
      : // Bought on a day nobody recorded: it may be before 1 July 2027.
        undatedSinceReform(parcel) ||
          dateDecides(
            parcel,
            soldOn,
            raw === null ? null : cents(proceeds - raw),
          )
        ? "unknownPurchaseDate"
        : raw !== null && figures === null
          ? "unknownCpi"
          : null);
  return {
    acquiredOn: parcel.dateIsLatest ? null : parcel.acquiredOn,
    quantity: parcel.quantity,
    proceeds,
    cost: figures?.cost ?? raw,
    gain: gap === null ? (figures?.gain ?? null) : null,
    discountable: !reform && heldTwelveMonths(parcel.acquiredOn, soldOn),
    gap,
    ...(reform ? { period: "afterReform" as const } : {}),
  };
}

/** The gain up to 30 June 2027 of units sold after it: a discount gain still. */
function beforeReformLine(
  parcel: Parcel,
  before: BeforeReform,
  soldOn: string,
): CgtDisposalParcel {
  const cost = before.cost === null ? null : cents(before.cost);
  const value = before.value === null ? null : cents(before.value);
  const gain = cost === null || value === null ? null : cents(value - cost);
  const gap =
    value === null
      ? before.valueGap
      : (before.gap ??
        (dateDecides(parcel, soldOn, gain) ? "unknownPurchaseDate" : null));
  return {
    acquiredOn: parcel.dateIsLatest ? null : parcel.acquiredOn,
    quantity: parcel.quantity,
    proceeds: value,
    cost,
    gain: gap === null ? gain : null,
    discountable: heldTwelveMonths(parcel.acquiredOn, soldOn),
    gap,
    period: "beforeReform",
  };
}

/** Revalue every parcel held at its market value on 30 June 2027. */
function revalue(
  parcels: Parcel[],
  securityId: string,
  reform: CgtReform,
): void {
  const unitValue = reform.unitValue(securityId);
  const valueGap = reform.valueGap?.(securityId) ?? "unknownValue";
  for (const parcel of parcels) {
    const value =
      unitValue === null ? null : cents(unitValue * parcel.quantity);
    parcel.before = { cost: parcel.cost, value, gap: parcel.gap, valueGap };
    parcel.cost = value;
    parcel.gap = value === null ? valueGap : null;
  }
}

/** The factor for one parcel's cost; 1 where it is not indexed. */
function factorFor(
  parcel: Parcel,
  soldOn: string,
  reform: CgtReform,
): number | null {
  if (
    soldOn < CGT_REFORM_DATE ||
    !heldTwelveMonths(parcel.acquiredOn, soldOn)
  ) {
    return 1;
  }
  // A revalued parcel's cost was incurred on the day it was deemed bought.
  return indexationFactor(
    parcel.before ? CGT_REFORM_DATE : parcel.acquiredOn,
    soldOn,
    reform.cpiOf,
  );
}

function sell(
  position: Position,
  row: CgtRow,
  method: CgtSaleMethod,
  reform: CgtReform,
): void {
  const ordered =
    method === "lowestGain" && row.proceeds !== null && row.quantity > 0
      ? byTaxableGain(
          position.parcels,
          row.proceeds / row.quantity,
          row.date,
          reform,
        )
      : byAge(position.parcels);
  const { taken, missing } = take(position, ordered, row.quantity);
  if (missing > 0) {
    position.short += missing;
    taken.push({
      acquiredOn: row.date,
      dateIsLatest: true,
      quantity: missing,
      cost: null,
      gap: "unitsNotRecorded",
      left: [],
    });
  }
  if (taken.length === 0) return;
  const proceeds =
    row.proceeds === null
      ? taken.map(() => null)
      : shareByWeight(
          row.proceeds,
          taken.map((parcel) => parcel.quantity),
        );
  const factors = taken.map((parcel) => factorFor(parcel, row.date, reform));
  const lines = taken.map((parcel, i) =>
    saleParcel(parcel, proceeds[i], row.date, factors[i]),
  );
  record(
    position,
    row,
    "sale",
    method,
    taken.flatMap((parcel, i) =>
      parcel.before
        ? [beforeReformLine(parcel, parcel.before, row.date), lines[i]]
        : [lines[i]],
    ),
  );
  taken.forEach((parcel, i) =>
    position.sold.push({
      line: lines[i],
      units: parcel.quantity,
      financialYear: row.financialYear,
      left: parcel.left,
      cost: parcel.cost === null ? null : cents(parcel.cost),
      factor: factors[i],
    }),
  );
}

function record(
  position: Position,
  row: CgtRow,
  kind: CgtDisposal["kind"],
  method: CgtSaleMethod | null,
  parcels: CgtDisposalParcel[],
): void {
  if (parcels.length === 0) return;
  position.sales.push({
    transactionId: row.id,
    date: row.date,
    financialYear: row.financialYear,
    accountId: row.accountId,
    securityId: row.securityId,
    kind,
    method,
    parcels,
  });
}

/** A disposal whose amount nobody can state. */
function unknownGain(
  parcel: Pick<Parcel, "acquiredOn" | "dateIsLatest" | "quantity" | "cost">,
  date: string,
  gap: CgtGap,
): CgtDisposalParcel {
  return {
    acquiredOn: parcel.dateIsLatest ? null : parcel.acquiredOn,
    quantity: parcel.quantity,
    proceeds: null,
    cost: parcel.cost === null ? null : cents(parcel.cost),
    gain: null,
    discountable: heldTwelveMonths(parcel.acquiredOn, date),
    gap,
  };
}

/** A gain with no cost left to set against it (CGT events G1, E4 and E10). */
function costBaseGain(
  gain: number,
  quantity: number,
  acquiredOn: string | null,
  discountable: boolean,
  date: string,
  undated = false,
): CgtDisposalParcel {
  const reform = date >= CGT_REFORM_DATE;
  const known = undated ? false : reform || acquiredOn !== null || discountable;
  return {
    acquiredOn,
    quantity,
    proceeds: gain,
    cost: 0,
    gain: known ? gain : null,
    discountable: !reform && discountable,
    gap: known ? null : "unknownPurchaseDate",
    ...(reform ? { period: "afterReform" as const } : {}),
  };
}

/** The units a cost base movement belongs to. */
interface AdjustmentTargets {
  held: Parcel[];
  sold: SoldParcel[];
}

/**
 * Whose cost a movement on `accountId` changes (spec section 2). A return of
 * capital is paid on the units held. A tax statement covers the whole year, so
 * its adjustment is for the units held at the end of it and those sold or
 * moved to another account during it.
 */
function adjustmentTargets(
  positions: readonly Position[],
  position: Position,
  row: CgtRow,
): AdjustmentTargets {
  const leftThisYear = (left: Parcel["left"]) =>
    left.some(
      (l) =>
        l.accountId === row.accountId && l.financialYear === row.financialYear,
    );
  const own: AdjustmentTargets = { held: position.parcels, sold: [] };
  if (
    row.action === InvestmentAction.RETURN_OF_CAPITAL &&
    own.held.length > 0
  ) {
    return own;
  }
  const others = positions.filter((p) => p !== position);
  return {
    held: [
      ...own.held,
      ...others.flatMap((p) => p.parcels.filter((x) => leftThisYear(x.left))),
    ],
    sold: [
      ...position.sold,
      ...others.flatMap((p) => p.sold.filter((x) => leftThisYear(x.left))),
    ].filter((x) => x.financialYear === row.financialYear),
  };
}

/** An unconvertible movement leaves every cost it touches unknown. */
function adjustByUnknown(targets: AdjustmentTargets): void {
  for (const sold of targets.sold) sold.cost = null;
  for (const parcel of targets.held) {
    parcel.cost = null;
    parcel.gap ??= "unknownRate";
  }
  for (const { line } of targets.sold) {
    line.cost = null;
    line.gain = null;
    line.gap ??= "unknownRate";
  }
}

/**
 * Move the cost of every target by units; returns the gains their cost could
 * not absorb, and a line of unknown gain where that cannot be told.
 */
function adjust(
  targets: AdjustmentTargets,
  amount: number,
  date: string,
): CgtDisposalParcel[] {
  const { held, sold } = targets;
  const units =
    held.reduce((sum, p) => sum + p.quantity, 0) +
    sold.reduce((sum, p) => sum + p.units, 0);
  const gains: CgtDisposalParcel[] = [];
  // Sold units take whole cents; the units held keep the exact remainder.
  let left = amount;
  sold.forEach((entry, i) => {
    const { line, units: soldUnits } = entry;
    const last = held.length === 0 && i === sold.length - 1;
    const share = last ? cents(left) : cents((amount * soldUnits) / units);
    left = roundMoney(left - share, 8);
    if (entry.cost === null) return;
    const moved = cents(entry.cost + share);
    entry.cost = Math.max(0, moved);
    const figures =
      line.proceeds === null
        ? null
        : indexed(entry.cost, line.proceeds, entry.factor);
    line.cost = figures?.cost ?? entry.cost;
    if (line.gap === null) {
      // A lower cost can leave a gain that now needs its CPI numbers.
      if (figures === null && line.proceeds !== null) line.gap = "unknownCpi";
      line.gain = figures?.gain ?? null;
    }
    if (moved < 0) {
      gains.push(
        costBaseGain(
          -moved,
          line.quantity,
          line.acquiredOn,
          line.discountable,
          date,
        ),
      );
    }
  });
  const heldUnits = held.reduce((sum, p) => sum + p.quantity, 0);
  for (const parcel of held) {
    if (parcel.cost === null) {
      if (amount < 0) {
        gains.push(unknownGain(parcel, date, parcel.gap ?? "unknownCost"));
      }
      continue;
    }
    const moved = parcel.cost + (left * parcel.quantity) / heldUnits;
    parcel.cost = Math.max(0, moved);
    const gain = cents(Math.max(0, -moved));
    if (gain > 0) {
      gains.push(
        costBaseGain(
          gain,
          parcel.quantity,
          parcel.dateIsLatest ? null : parcel.acquiredOn,
          heldTwelveMonths(parcel.acquiredOn, date),
          date,
          undatedSinceReform(parcel),
        ),
      );
    }
  }
  return gains;
}

function applyAdjustment(
  positions: readonly Position[],
  position: Position,
  row: CgtRow,
): void {
  if (row.adjustment === 0) return;
  const targets = adjustmentTargets(positions, position, row);
  const none = targets.held.length === 0 && targets.sold.length === 0;
  const nothing: Parameters<typeof unknownGain>[0] = {
    acquiredOn: row.date,
    dateIsLatest: true,
    quantity: 0,
    cost: null,
  };
  if (row.adjustment === null) {
    adjustByUnknown(targets);
    // The part of it above the cost, if any, would be this year's gain.
    record(position, row, "costBase", null, [
      unknownGain(nothing, row.date, "unknownRate"),
    ]);
    return;
  }
  if (none) {
    // An increase with nothing to raise changes no gain.
    if (row.adjustment < 0) {
      record(position, row, "costBase", null, [
        unknownGain(nothing, row.date, "noUnits"),
      ]);
    }
    return;
  }
  record(
    position,
    row,
    "costBase",
    null,
    adjust(targets, row.adjustment, row.date),
  );
}

/** Fold every holding's rows, in replay order, into its disposals. */
export function foldCgtParcels(
  rows: readonly CgtRow[],
  methodOf: (transactionId: string) => CgtSaleMethod,
  reform: CgtReform = NO_REFORM_FIGURES,
): CgtDisposal[] {
  const positions = new Map<string, Position>();
  const positionsOf = new Map<string, Position[]>();
  // The parcels each transfer out released, for the transfer in that names it.
  const inTransit = new Map<
    string,
    { row: CgtRow; position: Position; parcels: Parcel[] }
  >();

  let revalued = false;
  for (const row of rows) {
    if (!revalued && row.date >= CGT_REFORM_DATE) {
      revalued = true;
      for (const [securityId, held] of positionsOf) {
        for (const position of held) {
          revalue(position.parcels, securityId, reform);
        }
      }
      for (const { row: out, parcels } of inTransit.values()) {
        revalue(parcels, out.securityId, reform);
      }
    }
    const key = `${row.accountId}:${row.securityId}`;
    let position = positions.get(key);
    if (!position) {
      position = { parcels: [], short: 0, sales: [], sold: [] };
      positions.set(key, position);
      positionsOf.set(row.securityId, [
        ...(positionsOf.get(row.securityId) ?? []),
        position,
      ]);
    }
    const ownParcel = (dateIsLatest: boolean): Parcel => ({
      acquiredOn: row.date,
      dateIsLatest,
      quantity: row.quantity,
      cost: row.cost,
      gap: row.cost === null ? (row.gap ?? "unknownCost") : null,
      left: [],
    });

    switch (row.action) {
      case InvestmentAction.BUY:
      case InvestmentAction.REINVEST:
        if (row.quantity > 0) add(position, ownParcel(false));
        break;
      case InvestmentAction.ADD_SHARES:
        if (row.quantity > 0) {
          add(position, {
            ...ownParcel(true),
            cost: null,
            gap: "unknownCost",
          });
        }
        break;
      case InvestmentAction.TRANSFER_IN: {
        const moved = row.linkedTransactionId
          ? inTransit.get(row.linkedTransactionId)
          : undefined;
        if (!moved) {
          if (row.quantity > 0) add(position, ownParcel(true));
          break;
        }
        if (moved.row.taxpayer !== row.taxpayer) {
          // A sale at market value by one, and a purchase at it by the other.
          const given =
            moved.parcels.length > 0
              ? moved.parcels
              : [{ ...ownParcel(true), cost: null }];
          record(
            moved.position,
            moved.row,
            "ownerChange",
            null,
            given.map((parcel) =>
              unknownGain(parcel, moved.row.date, "changedOwner"),
            ),
          );
          if (row.quantity > 0) {
            add(position, {
              ...ownParcel(false),
              cost: null,
              gap: "changedOwner",
            });
          }
          break;
        }
        for (const parcel of moved.parcels) {
          add(position, {
            ...parcel,
            left: [
              ...parcel.left,
              {
                accountId: moved.row.accountId,
                financialYear: moved.row.financialYear,
              },
            ],
          });
        }
        const units = moved.parcels.reduce((sum, p) => sum + p.quantity, 0);
        if (row.quantity - units > HOLDING_QUANTITY_EPSILON) {
          add(position, {
            ...ownParcel(true),
            quantity: row.quantity - units,
            cost: null,
            gap: "unitsNotRecorded",
          });
        }
        break;
      }
      case InvestmentAction.TRANSFER_OUT:
      case InvestmentAction.REMOVE_SHARES: {
        const { taken, missing } = take(
          position,
          byAge(position.parcels),
          row.quantity,
        );
        position.short += missing;
        if (row.action === InvestmentAction.TRANSFER_OUT) {
          inTransit.set(row.id, { row, position, parcels: taken });
        }
        break;
      }
      case InvestmentAction.SELL:
        sell(position, row, methodOf(row.id), reform);
        break;
      case InvestmentAction.SPLIT: {
        const scaled = (units: number) =>
          applyActionToQuantity(units, InvestmentAction.SPLIT, row.quantity);
        for (const parcel of position.parcels) {
          parcel.quantity = scaled(parcel.quantity);
        }
        for (const sold of position.sold) sold.units = scaled(sold.units);
        position.short = scaled(position.short);
        break;
      }
      case InvestmentAction.RETURN_OF_CAPITAL:
      case InvestmentAction.COST_BASE_ADJUSTMENT:
        applyAdjustment(positionsOf.get(row.securityId) ?? [], position, row);
        break;
      default:
        break;
    }
  }
  return [...positions.values()]
    .flatMap((position) => position.sales)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
}

/**
 * A disposal's figures added up; null once any parcel's is unknown. A
 * `beforeReform` line's proceeds are a value, not money received, so they
 * leave the cost: proceeds less cost stays the gain.
 */
export function disposalTotal(
  disposal: CgtDisposal,
  field: "proceeds" | "cost" | "gain",
): number | null {
  const values = disposal.parcels.map((parcel) => {
    if (parcel.period !== "beforeReform" || field === "gain") {
      return parcel[field];
    }
    if (field === "proceeds") return 0;
    return parcel.cost === null || parcel.proceeds === null
      ? null
      : cents(parcel.cost - parcel.proceeds);
  });
  return values.some((value) => value === null)
    ? null
    : sumMoney(values as number[], CENTS);
}
