# Investment options held at a statement balance

Extends `docs/specs/superannuation.md` section 5c. A fund tracked by statement balance holds investment options (such as Balanced and Aggressive). Each option is a `SUPER_FUND` security, held as a dollar amount with no units or prices. A fund with no option behaves as before; a fund tracked by units is unchanged.

## 1. Data

The account's cash ledger stays the truth for the fund's balance. Nothing here holds money; it says which option each part of the ledger belongs to.

| Table | Holds |
|---|---|
| `super_fund_options` | one row per option: the fund, its `SUPER_FUND` security. Unique `(fund_id, security_id)` |
| `super_option_splits` | how new money is shared: fund, `effective_date`, option, `percent`. The percents of one `(fund_id, effective_date)` add up to 100 |
| `super_option_rows` | a ledger row given to one option (an explicit pick, or a statement's earnings): `transaction_id` (primary key), option |
| `super_option_switches` | fund, date, from option, to option, amount (> 0) |

All four carry `user_id`, have row-level security like `superannuation_funds`, and go in the backup.

## 2. Sharing the ledger

For an option at the end of day `d`: its share of the opening balance, plus its share of every non-VOID ledger row dated `<= d`, plus switches in, minus switches out.

- A row in `super_option_rows` goes wholly to that option.
- Any other row (contribution, tax, insurance, fees, other, imported, transfer) is shared by the split in force on its date: the newest `effective_date <= row date`. Each share is rounded to the currency's decimals and the difference goes to the option with the largest percent (lowest id on a tie), so the options add up to the ledger balance exactly.
- The opening balance, and every row dated before the first split, go to the first option at 100%.
- Switches of a day apply after that day's rows.

The first option added to a fund takes its whole history. Adding a later option changes nothing until a split or a switch names it.

## 3. Cost and gain

For each option, `cost` is the capital put in (every share of a row that is not earnings or fees, classified as in `superannuation.md` 5f) less the cost moved out by switches, plus the amount moved in by switches. A switch of amount `A` out of an option with balance `B` and cost `C` moves cost `C x A / B` (rounded) out of the source; the destination's cost rises by `A`. The difference `A - cost moved` is the source's gain that leaves with the money; the fund sums it as **Earned before switching**, a holdings row with value 0, cost `-gain` and gain `+gain`. So:

- the options plus that row add up to the fund's balance (value) and capital put in (cost);
- an option is credited only with what it earned itself.

An option's gain is `value - cost`.

## 4. Writes and refusals

Every check runs in the same transaction as the write, under the account's balance lock.

- **Add option.** The security is the owner's, of type `SUPER_FUND`, not already an option of another fund, and has no holding or investment transaction. The fund is tracked by `balance`.
- **Set split.** Percents are positive, add up to 100, over options of this fund. Refused when its date is on or before the newest statement row of the fund, because those earnings were computed from the old shares.
- **Statement.** A fund with options records a statement per option: `earnings = stated balance - option balance at end of date`, filed as in 5c and given to that option. Refused for a fund-level amount once options exist, when a later earnings row of that option exists, and when the option balance on that date is zero.
- **Switch.** Two different options of the fund; amount positive and not more than the source holds at the end of that date, nor leaving the source negative on any later date; refused when either option has a later statement row.
- **Delete switch** follows the same later-statement and non-negative checks.
- **Remove option.** Refused while it has a row, split or switch.
- A ledger row edited, voided or deleted carries its `super_option_rows` row with it (deleted with the transaction); the shares are computed on read.

A contribution recorded late, dated before a statement, is shared by the split; entering that option's statement again writes the correcting row.

## 5. Where the figures show

- Superannuation page: options of a fund with balance, and the statement and switch forms.
- Holdings list and portfolio summary: one row per option (cost, value, gain; shares and price blank) under the fund's account, plus **Earned before switching** when not zero. Net invested and totals equal what the account showed before options.
- Allocation by security: a slice per option; asset class and look-through allocations use the option security's asset-class weights.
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

- Automatic daily prices for options; options inside a fund tracked by units (decision pending); per-option rows in the performance charts and reports; importing a file that names options.
