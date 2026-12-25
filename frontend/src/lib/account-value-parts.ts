import type { AccountHoldings } from '@/types/investment';

/**
 * How an account's value splits between investments and idle cash, and what the
 * investments cost, in the account's currency.
 *
 * A super fund tracked by statement balance holds no securities: the server
 * sends its balance as `cashBalance` with `statementCapital` beside it, the
 * money put in. That balance is invested, so it is holdings here and never cash
 * (`docs/specs/superannuation.md` 5f).
 */
export function accountValueParts(
  account: Pick<
    AccountHoldings,
    'cashBalance' | 'totalMarketValue' | 'totalCostBasis' | 'statementCapital'
  >,
): { holdings: number; cash: number; costBasis: number } {
  const capital = account.statementCapital ?? null;
  return capital === null
    ? {
        holdings: account.totalMarketValue,
        cash: account.cashBalance,
        costBasis: account.totalCostBasis,
      }
    : { holdings: account.cashBalance, cash: 0, costBasis: capital };
}
