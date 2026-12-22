# Target asset allocation

Status: implemented. Code: `backend/src/securities/target-allocation.util.ts`, `backend/src/securities/target-allocation.service.ts`, `frontend/src/components/investments/TargetAllocationView.tsx` (page `/investments/allocation`).

## 1. What it answers

The owner sets a share per asset class. The page shows what is held in each class, the target, and how much to buy or sell. Amounts are by class, not by security: a fund can span several classes, so a per-security trade is not defined.

## 2. Classes

The canonical asset classes (`ASSET_CLASS_KEYS`), any custom class the owner typed on a security, and `other` for value with no class. `other` can be given a target like any class, and the securities behind it are named.

## 3. Current value

- Holdings: the same look-through as the asset-class chart (`SectorWeightingService.getAssetClassWeightings`).
- Cash: the balances of the selected accounts (and the other half of each linked pair), counted as `cash`. Holdings and cash are converted at the same rates, live where available, as the Investments page does. A fund split over 100% is scaled back to 100%.
- Balance mix: an investment account may say what its cash balance is invested in (`accounts.asset_weightings`, weights 0 to 1, same shape as `securities.asset_weightings`). That share of a positive balance counts in those classes; the rest, and any negative balance, stays cash. This is how a super option or other balance-only investment is classed. A linked pair is described on its brokerage half.

## 4. Targets

One row per owner (`asset_allocation_targets`). A mix is either empty (no targets) or adds to exactly 100, compared in hundredths of a percent, with no class listed twice. Saving replaces the whole mix in one upsert. A held class with no entry has a target of zero. Targets are percentages, so they apply to whichever accounts are selected.

## 5. Trades

`target value = known value x target / 100`, rounded to the reporting currency's places; the rounding residual goes on the largest target, so buys equal sells. `trade = target value - current value` (positive buys).

Amounts are `null` when any holding is unpriced or any holding or cash balance has no exchange rate, when nothing is saved, or when the known value is zero or less. The response names the unpriced symbols and missing pairs. Current shares are still shown, over the known subtotal.

## 6. Example

Targets 60 equity, 30 fixed income, 10 cash. Holdings: 3,000 equity ETF. One balance of 1,000 saved as 50% equity.

| Class | Current | Target | Trade |
|---|---|---|---|
| equity | 3,500 | 2,400 | sell 1,100 |
| fixedIncome | 0 | 1,200 | buy 1,200 |
| cash | 500 | 400 | sell 100 |

## 7. Not covered

Brokerage, capital gains tax, per-security suggestions, tolerance bands, rebalancing by new contributions only, and the AI assistant and MCP tools.
