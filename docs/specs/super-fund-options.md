# Investment options held at a statement balance

Extends `docs/specs/superannuation.md` section 5c. A fund tracked by statement balance holds investment options (such as Balanced and Aggressive). Each option is a `SUPER_FUND` security, held as a dollar amount with no units or prices. A fund with no option behaves as before; a fund tracked by units is unchanged.

## 1. Data

The account's cash ledger stays the truth for the fund's balance. Nothing here holds money; it says which option each part of the ledger belongs to.

| Table | Holds |
|---|---|
| `super_fund_options` | one row per option: the fund, its `SUPER_FUND` security, its `position` (order of adding; the lowest is the first option). `UNIQUE (security_id)` |
| `super_option_splits` | how new money is shared: fund, `effective_date`, option, `percent NUMERIC(5,2)`. The percents of one `(fund_id, effective_date)` add up to exactly 100 |
| `super_option_rows` | a ledger row given to one option (an explicit pick, or a statement's earnings): `transaction_id` (primary key), option |
| `super_option_switches` | fund, date, `sequence` (order within a day), from option, to option, amount (> 0) |

All four carry `user_id`, have row-level security like `superannuation_funds`, and go in the backup.

## 2. Sharing the ledger

Ledger rows are replayed oldest first. A day's rows come first, then that day's switches in `sequence` order. VOID rows and future-dated rows count nothing. The opening balance belongs to the first option and is capital.

| Row | Goes to |
|---|---|
| Listed in `super_option_rows` with an option of this fund | that option |
| Money in that is not earnings (contribution, transfer in) | the split in force: the newest `effective_date <= row date`; before the first split, the first option |
| Earnings, and any money out (tax, insurance, fees, withdrawal, transfer out) | in proportion to the option balances before the row; with every balance zero, the split |

- A shared amount is rounded to `moneyDecimalsFor` the currency by largest remainder, on absolute units with the sign reapplied. A tie goes to the lowest `position`. The options therefore add up to the ledger balance exactly.
- A row in `super_option_rows` for another account's fund (a transaction moved between accounts) is ignored and shared as above.
- A statement of zero balance is allowed, as in 5c.

## 3. Cost and gain

`cost` is the capital put in (every share of a row that is not earnings or fees, classified as in `superannuation.md` 5f, with the same fees category) less cost moved out by switches, plus amounts switched in. A switch of `A` out of an option with balance `B` and cost `C` moves cost `C x A / B` (rounded) out; the destination's cost rises by `A`. The difference `A - moved` is summed over the fund as **Gain or loss before switching**: a holdings row with value 0, cost `-difference`, gain `+difference` and no percentage, left out of allocation. So options plus that row add up to the fund's balance and capital put in, and each option is credited only with what it earned itself.

A gain is `value - cost`. A percentage over a cost of zero or less is 0. A row with a non-zero value or cost is kept, even at value 0.

A fund with no recorded ledger row is still cash (5f): it shows no option rows and refuses a switch.

## 4. Writes and refusals

Checks run in the same transaction as the write, under the account's balance lock.

- **Add option.** The security is the owner's, of type `SUPER_FUND`, and has no holding or investment transaction. The fund is tracked by `balance` and its account holds no trades. In a fund tracked by units, the security must instead be a holding of exactly one unit (4a).
- **Set split.** Percents positive and adding to 100, over options of this fund. Replaces any split of the same date. Refused when its date is on or before the newest earnings row of the fund.
- **Statement.** A fund with options records one per option: earnings = stated balance minus the option's balance on that date before that date's switches, filed as in 5c and given to the option. Refused for a fund-level amount; when any option has a later earnings row; when a switch of that option is dated after it; and when the fund's ledger balance on the date is zero.
- **Switch.** Two different options of the fund; positive amount no more than the source holds on that date, leaving no option negative on any later date; refused when the fund has no ledger row, is already inconsistent, or has an earnings row dated after it.
- **Delete split** follows the checks of set split.
- **Delete switch** follows the same later-earnings and non-negative checks. To correct an older figure, delete newest first.
- **Earnings on the fund's form** name an option.
- **Remove option.** Refused while it has a row, split or switch, or while it is the first option and another exists.
- **Security.** A security that is an option cannot be deleted.
- **Undo.** A deleted or redone earnings row is filed under its option again.
- **Fund.** While it has options, changing it to units or removing it is refused.

Ordinary ledger writes (edit, VOID, delete, import, bulk) are not guarded: every reader replays the ledger, and a replay that leaves an option negative or a switch larger than its source answers **inconsistent**, naming the switch, with no option figures (the fund shows as one row as in 5f).

A contribution recorded late, dated before a statement, is shared by the split; entering that option's statement again writes the correcting row.

A support backup cut to a date window carries no option tables.

## 4a. A statement value inside a fund tracked by units

A defined benefit part (such as a military scheme's employer share) is a `SUPER_FUND` holding of exactly one unit inside a units fund, whose price is the stated amount. Recording a statement for it writes that day's price; it has no ledger share, split or switch. The holdings list shows its value, cost and gain with units and price blank, and the Superannuation page shows it as a statement balance beside the unit holdings. Nothing changes in the unit holdings.

## 5. Where the figures show

- Superannuation page: options of a fund with balance, and the statement and switch forms.
- Holdings list and portfolio summary: one row per option (cost, value, gain; shares and price blank) under the fund's account, plus **Earned before switching** when not zero. Net invested and totals equal what the account showed before options.
- Allocation by security: a slice per option. Asset class, look-through and target allocations treat the fund as they did before options; splitting them by the option securities' weights is a later change.
- Performance charts and reports keep the fund as one row (5f); a row per option is a later change.

## 6. Worked example

Made-up figures, AUD. Opening balance 100,000, one option Balanced (100%). 30 Sep statement Balanced 101,000 (earnings 1,000). 1 Oct switch 50,500 Balanced to Aggressive, and a split 100% Aggressive from 1 Oct. 1 Nov employer contribution 1,000. 31 Dec statements Balanced 51,000, Aggressive 53,000.

Switch: B = 101,000, C = 100,000, A = 50,500; cost moved 50,000, gain moved 500. Balanced: cost 50,000, balance 50,500. Aggressive: cost 50,500, balance 50,500. The 1 Nov contribution goes to Aggressive: cost and balance 51,500.

| Row | Cost | Value | Gain |
|---|---|---|---|
| Balanced | 50,000 | 51,000 | 1,000 |
| Aggressive | 51,500 | 53,000 | 1,500 |
| Earned before switching | -500 | 0 | 500 |
| Fund | 101,000 | 104,000 | 3,000 |

The 31 Dec statements write Balanced 51,000 - 50,500 = +500 and Aggressive 53,000 - 51,500 = +1,500.

## 7. Invariants

- Sum of option balances = ledger balance on every date (section 2 rounding).
- Sum of option costs plus Earned-before-switching cost = fund capital put in.
- A refused write changes nothing.

## 8. Not in this cut

- Automatic daily prices for options; per-option rows in the performance charts and reports; importing a file that names options.
