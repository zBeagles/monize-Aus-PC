import { fromScaledUnits, toScaledUnits } from "../common/round.util";

/**
 * Shares a balance-tracked fund's cash ledger between its investment options
 * (docs/specs/super-fund-options.md sections 2 and 3). Pure: nothing here
 * reads or writes, and every amount is counted in whole money units.
 */

export interface SuperOption {
  id: string;
  /** Order of adding; the lowest is the first option. */
  position: number;
}

export interface SuperOptionSplit {
  effectiveDate: string;
  optionId: string;
  /** Hundredths of a percent: 100% is 10000. */
  weight: number;
}

export interface SuperOptionLedgerRow {
  date: string;
  amount: number;
  /** `capital` is anything that is not earnings or a fee (5f). */
  kind: "earnings" | "fee" | "capital";
  /** The option the row was given to, or `null` to share it. */
  optionId: string | null;
}

export interface SuperOptionSwitch {
  id: string;
  date: string;
  sequence: number;
  fromOptionId: string;
  toOptionId: string;
  amount: number;
}

export interface SuperOptionLedgerInput {
  decimals: number;
  openingBalance: number;
  options: readonly SuperOption[];
  splits: readonly SuperOptionSplit[];
  /** Non-VOID, not future-dated. */
  rows: readonly SuperOptionLedgerRow[];
  switches: readonly SuperOptionSwitch[];
}

export interface SuperOptionFigures {
  optionId: string;
  balance: number;
  /** Capital put in, less cost switched out, plus amounts switched in. */
  cost: number;
}

/** Why a replay cannot be trusted; `switchId` when a switch no longer fits. */
export interface SuperOptionInconsistency {
  date: string;
  switchId: string | null;
}

export interface SuperOptionLedgerResult {
  options: SuperOptionFigures[];
  /** Gain or loss that left an option with switched money. */
  beforeSwitching: number;
  inconsistent: SuperOptionInconsistency | null;
}

interface State {
  balance: Map<string, bigint>;
  cost: Map<string, bigint>;
  carried: bigint;
}

const abs = (n: bigint): bigint => (n < 0n ? -n : n);

/** `value x numerator / denominator`, rounded half away from zero. */
function scaledRatio(value: bigint, numerator: bigint, denominator: bigint) {
  const product = value * numerator;
  const half = abs(denominator) / 2n;
  const magnitude = (abs(product) + half) / abs(denominator);
  return product < 0n !== denominator < 0n ? -magnitude : magnitude;
}

/**
 * `amount` shared by `weights` (in the options' position order) by largest
 * remainder, so the shares add up to it exactly and none has the other sign.
 */
function share(amount: bigint, weights: readonly bigint[]): bigint[] {
  const total = weights.reduce((a, b) => a + b, 0n);
  const units = abs(amount);
  const parts = weights.map((w) => (units * w) / total);
  let left = units - parts.reduce((a, b) => a + b, 0n);
  const byRemainder = weights
    .map((w, i) => ({ i, remainder: (units * w) % total }))
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.i - b.i
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
  for (const { i } of byRemainder) {
    if (left === 0n) break;
    parts[i] += 1n;
    left -= 1n;
  }
  return amount < 0n ? parts.map((p) => -p) : parts;
}

/** The percentages in force on `date`; the first option before any split. */
function splitWeights(
  splits: readonly SuperOptionSplit[],
  ids: readonly string[],
  date: string,
): bigint[] {
  const effective = splits
    .map((s) => s.effectiveDate)
    .filter((d) => d <= date)
    .sort()
    .pop();
  if (!effective) return ids.map((_, i) => (i === 0 ? 1n : 0n));
  return ids.map((id) =>
    BigInt(
      splits.find((s) => s.effectiveDate === effective && s.optionId === id)
        ?.weight ?? 0,
    ),
  );
}

export function replaySuperOptions(
  input: SuperOptionLedgerInput,
): SuperOptionLedgerResult {
  const { decimals } = input;
  const ids = [...input.options]
    .sort((a, b) => a.position - b.position)
    .map((o) => o.id);
  if (ids.length === 0) {
    return { options: [], beforeSwitching: 0, inconsistent: null };
  }
  const zero = () => new Map(ids.map((id) => [id, 0n]));
  const state: State = { balance: zero(), cost: zero(), carried: 0n };
  const add = (map: Map<string, bigint>, id: string, value: bigint) =>
    map.set(id, map.get(id)! + value);

  const opening = toScaledUnits(input.openingBalance, decimals);
  add(state.balance, ids[0], opening);
  add(state.cost, ids[0], opening);

  let inconsistent: SuperOptionInconsistency | null = null;
  const flag = (date: string, switchId: string | null) => {
    inconsistent ??= { date, switchId };
  };

  const applyRow = (row: SuperOptionLedgerRow) => {
    const amount = toScaledUnits(row.amount, decimals);
    let parts: bigint[];
    if (row.optionId !== null && ids.includes(row.optionId)) {
      parts = ids.map((id) => (id === row.optionId ? amount : 0n));
    } else {
      const balances = ids.map((id) => state.balance.get(id)!);
      const held =
        balances.every((b) => b >= 0n) && balances.some((b) => b > 0n);
      const byBalance = (row.kind !== "capital" || amount < 0n) && held;
      parts = share(
        amount,
        byBalance ? balances : splitWeights(input.splits, ids, row.date),
      );
    }
    ids.forEach((id, i) => {
      add(state.balance, id, parts[i]);
      if (row.kind === "capital") add(state.cost, id, parts[i]);
      if (state.balance.get(id)! < 0n) flag(row.date, null);
    });
  };

  const applySwitch = (s: SuperOptionSwitch) => {
    const amount = toScaledUnits(s.amount, decimals);
    const source = state.balance.get(s.fromOptionId);
    if (source === undefined || !ids.includes(s.toOptionId)) return;
    if (amount > source || source <= 0n) {
      flag(s.date, s.id);
      return;
    }
    const moved = scaledRatio(state.cost.get(s.fromOptionId)!, amount, source);
    add(state.balance, s.fromOptionId, -amount);
    add(state.balance, s.toOptionId, amount);
    add(state.cost, s.fromOptionId, -moved);
    add(state.cost, s.toOptionId, amount);
    state.carried += amount - moved;
  };

  // A day's rows come first, then that day's switches in sequence.
  const events = [
    ...input.rows.map((row, i) => ({
      date: row.date,
      order: 0,
      sequence: i,
      run: () => applyRow(row),
    })),
    ...input.switches.map((s) => ({
      date: s.date,
      order: 1,
      sequence: s.sequence,
      run: () => applySwitch(s),
    })),
  ].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.order - b.order ||
      a.sequence - b.sequence,
  );
  events.forEach((e) => e.run());

  const out = (units: bigint) => fromScaledUnits(units, decimals);
  return {
    options: ids.map((id) => ({
      optionId: id,
      balance: out(state.balance.get(id)!),
      cost: out(state.cost.get(id)!),
    })),
    beforeSwitching: out(state.carried),
    inconsistent,
  };
}
