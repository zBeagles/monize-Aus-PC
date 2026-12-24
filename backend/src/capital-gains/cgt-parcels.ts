import { addMonthsClamped } from "../common/recurrence";
import { roundMoney, sumMoney } from "../common/round.util";
import { InvestmentAction } from "../securities/entities/investment-transaction.entity";
import {
  applyActionToQuantity,
  HOLDING_QUANTITY_EPSILON,
} from "../securities/investment-replay.util";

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
  | "noUnits";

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
): Parcel[] {
  const taxable = (parcel: Parcel): number => {
    if (parcel.cost === null) return Number.POSITIVE_INFINITY;
    const gain = unitPrice - parcel.cost / parcel.quantity;
    return roundMoney(
      gain > 0 && heldTwelveMonths(parcel.acquiredOn, soldOn) ? gain / 2 : gain,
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
    taken.push({ ...parcel, quantity: units, cost });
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
  });
}

function saleParcel(
  parcel: Parcel,
  proceeds: number | null,
  soldOn: string,
): CgtDisposalParcel {
  const cost = parcel.cost === null ? null : cents(parcel.cost);
  const gain =
    cost === null || proceeds === null ? null : cents(proceeds - cost);
  const discountable = heldTwelveMonths(parcel.acquiredOn, soldOn);
  // An unknown purchase date only matters where it decides the discount.
  const dateMatters =
    parcel.dateIsLatest && !discountable && gain !== null && gain > 0;
  const gap =
    parcel.gap ??
    (proceeds === null
      ? "unknownRate"
      : dateMatters
        ? "unknownPurchaseDate"
        : null);
  return {
    acquiredOn: parcel.dateIsLatest ? null : parcel.acquiredOn,
    quantity: parcel.quantity,
    proceeds,
    cost,
    gain: gap === null ? gain : null,
    discountable,
    gap,
  };
}

function sell(position: Position, row: CgtRow, method: CgtSaleMethod): void {
  const ordered =
    method === "lowestGain" && row.proceeds !== null && row.quantity > 0
      ? byTaxableGain(position.parcels, row.proceeds / row.quantity, row.date)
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
  const lines = taken.map((parcel, i) =>
    saleParcel(parcel, proceeds[i], row.date),
  );
  record(position, row, "sale", method, lines);
  taken.forEach((parcel, i) =>
    position.sold.push({
      line: lines[i],
      units: parcel.quantity,
      financialYear: row.financialYear,
      left: parcel.left,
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
): CgtDisposalParcel {
  const known = acquiredOn !== null || discountable;
  return {
    acquiredOn,
    quantity,
    proceeds: gain,
    cost: 0,
    gain: known ? gain : null,
    discountable,
    gap: known ? null : "unknownPurchaseDate",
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
  sold.forEach(({ line, units: soldUnits }, i) => {
    const last = held.length === 0 && i === sold.length - 1;
    const share = last ? cents(left) : cents((amount * soldUnits) / units);
    left = roundMoney(left - share, 8);
    if (line.cost === null) return;
    const moved = cents(line.cost + share);
    line.cost = Math.max(0, moved);
    if (line.gain !== null && line.proceeds !== null) {
      line.gain = cents(line.proceeds - line.cost);
    }
    if (moved < 0) {
      gains.push(
        costBaseGain(-moved, line.quantity, line.acquiredOn, line.discountable),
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
): CgtDisposal[] {
  const positions = new Map<string, Position>();
  const positionsOf = new Map<string, Position[]>();
  // The parcels each transfer out released, for the transfer in that names it.
  const inTransit = new Map<
    string,
    { row: CgtRow; position: Position; parcels: Parcel[] }
  >();

  for (const row of rows) {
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
        sell(position, row, methodOf(row.id));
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

/** A disposal's figures added up; null once any parcel's is unknown. */
export function disposalTotal(
  disposal: CgtDisposal,
  field: "proceeds" | "cost" | "gain",
): number | null {
  const values = disposal.parcels.map((parcel) => parcel[field]);
  return values.some((value) => value === null)
    ? null
    : sumMoney(values as number[], CENTS);
}
