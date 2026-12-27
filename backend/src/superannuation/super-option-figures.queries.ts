import { EntityManager } from "typeorm";
import { roundMoney } from "../common/round.util";
import {
  findOptionFund,
  readLedgerInput,
  readOptions,
} from "./super-option.queries";
import { replaySuperOptions } from "./super-option-ledger";

/** A balance-tracked fund as one row per option, in the fund's currency. */
export interface SuperOptionBreakdown {
  options: {
    securityId: string;
    symbol: string;
    name: string;
    value: number;
    cost: number;
    gain: number;
  }[];
  /** Gain or loss that left an option with switched money. */
  beforeSwitching: number;
}

/**
 * The fund's options for a holdings list. `null` when it has none, or when its
 * entries no longer match its switches: the fund then shows as one row
 * (docs/specs/super-fund-options.md section 4).
 */
export async function loadSuperOptionBreakdown(
  m: EntityManager,
  userId: string,
  accountId: string,
): Promise<SuperOptionBreakdown | null> {
  const fund = await findOptionFund(m, userId, accountId);
  if (!fund) return null;
  const options = (await readOptions(m, userId, fund.fundId)).filter(
    (o) => o.kind === "shared",
  );
  if (options.length === 0) return null;
  const replay = replaySuperOptions(await readLedgerInput(m, userId, fund));
  if (replay.inconsistent) return null;
  return {
    options: options.map((option) => {
      const figures = replay.options.find((o) => o.optionId === option.id)!;
      return {
        securityId: option.securityId,
        symbol: option.symbol,
        name: option.name,
        value: figures.balance,
        cost: figures.cost,
        gain: roundMoney(figures.balance - figures.cost, fund.decimals),
      };
    }),
    beforeSwitching: replay.beforeSwitching,
  };
}

/** The securities a units fund holds as a stated value, not as units. */
export async function loadStatementValueSecurities(
  m: EntityManager,
  userId: string,
): Promise<Set<string>> {
  const rows: { security_id: string }[] = await m.query(
    `SELECT security_id FROM super_fund_options
      WHERE user_id = $1 AND kind = 'value'`,
    [userId],
  );
  return new Set(rows.map((r) => r.security_id));
}
