import {
  AccountBalanceAsOf,
  AccountBalancesReportService,
} from "../accounts/account-balances-report.service";
import { FIAT_MONEY_DECIMALS, sumMoney } from "../common/round.util";
import { SuperInvestmentYear, SuperValuationNote } from "./super-earnings";

/** A unit-tracked investment and the cash half of its pair, if it has one. */
export interface SuperUnitFund {
  id: string;
  accountId: string;
  cashAccountId: string | null;
}

/** `null` when the account's holdings cannot be valued on that date. */
function valueOf(
  fund: SuperUnitFund,
  rows: ReadonlyMap<string, AccountBalanceAsOf>,
): number | null {
  const holdings = rows.get(fund.accountId);
  const cash = fund.cashAccountId ? rows.get(fund.cashAccountId) : holdings;
  if (!holdings || !cash || holdings.marketValue === null) return null;
  return sumMoney([cash.balance, holdings.marketValue], FIAT_MONEY_DECIMALS);
}

function noteOf(
  accountId: string,
  dates: ReadonlyArray<ReadonlyMap<string, AccountBalanceAsOf>>,
): SuperValuationNote {
  const rows = dates.flatMap((d) => d.get(accountId) ?? []);
  return {
    missingPrice: rows.some((r) => r.unpricedHoldingsCount > 0),
    missingRatePairs: [...new Set(rows.flatMap((r) => r.missingRatePairs))],
    approximate: rows.some(
      (r) => r.approximatedPriceCount > 0 || r.approximatedRatePairs.length > 0,
    ),
  };
}

/**
 * What each unit-tracked investment was worth at the start and end of the year
 * (docs/specs/superannuation.md 5d): cash plus holdings at market value, as the
 * Account Balances report measures them. No earnings or return is derived.
 *
 * Call outside a transaction: the report may fetch a missing price or rate.
 */
export async function readSuperUnitValues(
  report: AccountBalancesReportService,
  userId: string,
  funds: readonly SuperUnitFund[],
  openingDate: string,
  closingDate: string,
): Promise<Map<string, SuperInvestmentYear>> {
  if (funds.length === 0) return new Map();
  const ids = funds.flatMap((f) =>
    f.cashAccountId ? [f.accountId, f.cashAccountId] : [f.accountId],
  );
  const at = async (date: string) => {
    const { accounts } = await report.getBalancesAsOf(userId, date, [], ids);
    return new Map(accounts.map((a) => [a.accountId, a]));
  };
  const opening = await at(openingDate);
  const closing = await at(closingDate);
  return new Map(
    funds.map((f) => [
      f.id,
      {
        opening: valueOf(f, opening),
        earnings: null,
        closing: valueOf(f, closing),
        lastStatementDate: null,
        returnPercent: null,
        valuation: noteOf(f.accountId, [opening, closing]),
      },
    ]),
  );
}
