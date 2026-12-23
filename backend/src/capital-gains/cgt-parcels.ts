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
  "unknownCost" | "unknownRate" | "unknownPurchaseDate" | "unitsNotRecorded";

/** One ledger row, in replay order, with its amounts in AUD. */
export interface CgtRow {
  id: string;
  date: string;
  financialYear: number;
  accountId: string;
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
  kind: "sale" | "costBase";
  method: CgtSaleMethod | null;
  parcels: CgtDisposalParcel[];
}

interface Position {
  parcels: Parcel[];
  /** Units sold before the ledger shows them bought. */
  short: number;
  sales: CgtDisposal[];
}

const CENTS = 2;
const cents = (value: number): number => roundMoney(value, CENTS);

/** Sold after 12 full months, leaving out the days of purchase and sale (CGT-2). */
export function heldTwelveMonths(acquiredOn: string, soldOn: string): boolean {
  return soldOn > addMonthsClamped(acquiredOn, 12);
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
  position.sales.push({
    transactionId: row.id,
    date: row.date,
    financialYear: row.financialYear,
    accountId: row.accountId,
    securityId: row.securityId,
    kind: "sale",
    method,
    parcels: taken.map((parcel, i) =>
      saleParcel(parcel, proceeds[i], row.date),
    ),
  });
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

/** Move the cost of the parcels held; returns the gains the cost could not absorb. */
function adjustHeld(
  position: Position,
  amount: number,
  date: string,
): CgtDisposalParcel[] {
  const units = position.parcels.reduce((sum, p) => sum + p.quantity, 0);
  const gains: CgtDisposalParcel[] = [];
  for (const parcel of position.parcels) {
    if (parcel.cost === null) continue;
    const moved = parcel.cost + (amount * parcel.quantity) / units;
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

/**
 * The same for units already gone: the cost of what was sold from the holding
 * in the row's financial year moves instead.
 */
function adjustSold(
  position: Position,
  row: CgtRow,
  amount: number,
): CgtDisposalParcel[] {
  const sold = position.sales
    .filter(
      (sale) =>
        sale.kind === "sale" && sale.financialYear === row.financialYear,
    )
    .flatMap((sale) => sale.parcels);
  if (sold.length === 0) {
    return amount < 0 ? [costBaseGain(cents(-amount), 0, null, false)] : [];
  }
  const shares = shareByWeight(
    amount,
    sold.map((parcel) => parcel.quantity),
  );
  const gains: CgtDisposalParcel[] = [];
  sold.forEach((parcel, i) => {
    if (parcel.cost === null) return;
    const moved = cents(parcel.cost + shares[i]);
    parcel.cost = Math.max(0, moved);
    if (parcel.gain !== null && parcel.proceeds !== null) {
      parcel.gain = cents(parcel.proceeds - parcel.cost);
    }
    if (moved < 0) {
      gains.push(
        costBaseGain(
          -moved,
          parcel.quantity,
          parcel.acquiredOn,
          parcel.discountable,
        ),
      );
    }
  });
  return gains;
}

/** Fold every holding's rows, in replay order, into its disposals. */
export function foldCgtParcels(
  rows: readonly CgtRow[],
  methodOf: (transactionId: string) => CgtSaleMethod,
): CgtDisposal[] {
  const positions = new Map<string, Position>();
  // The parcels each transfer out released, for the transfer in that names it.
  const inTransit = new Map<string, Parcel[]>();

  for (const row of rows) {
    const key = `${row.accountId}:${row.securityId}`;
    let position = positions.get(key);
    if (!position) {
      position = { parcels: [], short: 0, sales: [] };
      positions.set(key, position);
    }
    const ownParcel = (dateIsLatest: boolean): Parcel => ({
      acquiredOn: row.date,
      dateIsLatest,
      quantity: row.quantity,
      cost: row.cost,
      gap: row.cost === null ? (row.gap ?? "unknownCost") : null,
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
        for (const parcel of moved) add(position, parcel);
        const units = moved.reduce((sum, p) => sum + p.quantity, 0);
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
          inTransit.set(row.id, taken);
        }
        break;
      }
      case InvestmentAction.SELL:
        sell(position, row, methodOf(row.id));
        break;
      case InvestmentAction.SPLIT:
        for (const parcel of position.parcels) {
          parcel.quantity = applyActionToQuantity(
            parcel.quantity,
            row.action,
            row.quantity,
          );
        }
        break;
      case InvestmentAction.RETURN_OF_CAPITAL:
      case InvestmentAction.COST_BASE_ADJUSTMENT: {
        if (row.adjustment === null) {
          for (const parcel of position.parcels) {
            parcel.cost = null;
            parcel.gap ??= "unknownRate";
          }
          break;
        }
        if (row.adjustment === 0) break;
        const parcels =
          position.parcels.length > 0
            ? adjustHeld(position, row.adjustment, row.date)
            : adjustSold(position, row, row.adjustment);
        if (parcels.length > 0) {
          position.sales.push({
            transactionId: row.id,
            date: row.date,
            financialYear: row.financialYear,
            accountId: row.accountId,
            securityId: row.securityId,
            kind: "costBase",
            method: null,
            parcels,
          });
        }
        break;
      }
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
