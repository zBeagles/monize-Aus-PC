# Capital gains for tax

Status: requested by the owner 2026-12-23. Australian resident individuals only. Written per `docs/financial-calculation-contract.md` section 9.

## 1. What it is

The net capital gain or loss for one person and financial year, from the sales recorded in investment accounts outside super. Page: Taxes, Capital Gains. The Realized Gains report stays as it is: it measures performance at average cost, which the ATO does not accept for shares bought at different times. This page tracks each purchase as its own **parcel**, with its own date and cost.

Rules in force until 30 June 2027 only (section 7). It writes nothing but its own settings.

## 2. Parcels

One history per investment account and security, folded in replay order (`INVESTMENT_REPLAY_ORDER`, transfers out before in). Every amount comes from `replayPositionBasis` with AUD as its target currency, so a foreign purchase is converted at its own row's rate or the market rate on its own date, and a sale at its own.

| Row | Effect |
|---|---|
| Buy, reinvestment | A new parcel: the date, the units, the cost including brokerage |
| Sale, redemption | Takes units from parcels (section 3). Proceeds are net of brokerage and shared by units |
| Transfer between the owner's accounts | Moves parcels, oldest first, keeping their dates and costs. Not a sale |
| Transfer in with no other half recorded | A parcel at the row's own cost whose true purchase date is no later than the row's |
| Split | Scales every parcel's units; costs and dates stay |
| Return of capital, AMIT cost base decrease | Lowers every parcel held, by units. What a parcel's cost cannot absorb is a gain on that parcel that day (CGT events G1, E4 and E10) |
| AMIT cost base increase | Raises every parcel held, by units |
| The same three with no units held | Applied to the parcels sold from that holding in the same financial year, by units: a statement for units sold in March is dated 30 June |
| Units added with no purchase | A parcel of unknown cost and date |
| Units removed with no sale | Taken oldest first; no gain or loss is worked out |

VOID rows do nothing. Accounts in a super fund (either half) are left out: super is taxed inside the fund.

## 3. Which units were sold

The seller chooses which parcels a sale came from. Each sale carries one of:

- `fifo` (the default): oldest first.
- `lowestGain`: the units with the smallest taxable gain first, counting half of a gain on a parcel held for 12 months. Unknown-cost parcels last.

The choice is stored per sale, so changing how this year's sale is matched does not alter an earlier one. It can alter a later sale of the same holding, because different parcels are left.

## 4. Invariants

- **CGT-1 Conservation.** The units and costs taken by sales plus those left equal those acquired, adjusted only by the rows in section 2. A sale's parcel proceeds add up to its proceeds to the cent.
- **CGT-2 12 months.** The discount needs a sale date after the purchase date plus 12 months: the days of purchase and sale are both left out ([ATO](https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/calculating-your-cgt/cgt-discount)). A parcel bought 10 March 2025 has it from 11 March 2026.
- **CGT-3 Losses before discount.** Losses come off gains before the discount: this year's, then those carried in; from gains with no discount first, then from gains with it, which gives the lowest tax.
- **CGT-4 Losses carry, gains do not.** Losses left over carry to the next year. A net capital gain is never negative.
- **CGT-5 Unknown is not zero.** A sale drawing on units with no known cost, rate or purchase date that matters has no gain figure. The year's net gain is then withheld (`null`), the holdings are named with the repair, and the known part is in its own field.
- **CGT-6 Per person.** A gain belongs to the account's owner; a joint or unassigned account's is shared equally (`taxMemberShare`). Losses never move between people. With a household and no person chosen there is no figure.

## 5. Statement gains

A fund's tax statement carries the total capital gain H (18H) and the net gain A (18A) after the fund halved its discounted part. The person's own losses come off before that discount, so the page takes them apart: discounted part D = 2 x (H - A), other part H - D. When H is missing or the two do not fit (D below zero or above H), A is taken as an other gain, as the statement states it.

The Tax Summary already counts 18A as income. `netGainBeyondStatements` = net capital gain - sum of 18A is what the Tax Estimate's "Net capital gain" answer needs. It is negative when losses reduce the statement gains; the estimate cannot take a negative answer yet.

## 6. Losses from earlier years

Losses are carried by folding every year from the first one with a sale or a statement (never before FY2001). The owner can instead state the unused losses carried into a year, from the notice of assessment or last return: the fold then starts at that year with that figure. One such figure per person. A year in the fold whose figures are not all known makes every later year's carried loss unknown, so the net gain is withheld until the figure is entered (zero counts).

## 7. Statuses with no figure

| Status | Condition |
|---|---|
| `unsupportedYear` | Before FY2001, or FY2028 on. From 1 July 2027 indexation and a 30% minimum tax replace the discount for gains accruing after that date; that is a later change |
| `financialYearNotJuly`, `currencyNotAud`, `choosePerson`, `notStarted` | As `docs/specs/tax-estimate.md` section 2 |

## 8. Numerical examples

Brokerage is included in cost and taken off proceeds.

| # | History | Result |
|---|---|---|
| 1 | Buy 100 for 1,000.00 on 2024-01-10, buy 100 for 1,500.00 on 2025-12-01, sell 150 for 3,000.00 on 2026-02-01 | FIFO: 100 units, proceeds 2,000.00, cost 1,000.00, gain 1,000.00 with discount; 50 units, proceeds 1,000.00, cost 750.00, gain 250.00 without. Net 250.00 + 500.00 = **750.00** |
| 2 | As 1, `lowestGain` | Per unit: old (20 - 10) / 2 = 5, new 20 - 15 = 5; a tie goes to the oldest. As 1 |
| 3 | As 1 with the sale for 2,400.00 (16.00 each), `lowestGain` | Old 3.00, new 1.00: 100 new units, gain 100.00; 50 old units, gain 300.00 with discount. Net 100.00 + 150.00 = **250.00** (FIFO: 600.00 with discount, 50.00 without: 350.00) |
| 4 | As 1 plus a loss of 400.00 in the year and 100.00 carried in | 500.00 off: 250.00 other, then 250.00 of 1,000.00. Net 750.00 / 2 = **375.00** |
| 5 | Loss of 400.00, no gains | Net 0.00, carried forward 400.00 |
| 6 | Statement 18H 300.00, 18A 160.00; loss 60.00 | D = 280.00, other 20.00. After the loss: other 0, discounted 240.00. Net **120.00**; beyond statements -40.00 |
| 7 | Buy 10 for 20.00, AMIT decrease 30.00 | Cost 0.00, gain 10.00 on 30 June |
| 8 | Buy 100 for 1,000.00 on 2024-08-01, sell all for 1,200.00 on 2026-03-01, AMIT decrease 50.00 dated 2026-06-30 | The sale's cost is 950.00, gain 250.00 with discount |

## 9. Not modelled

Stated on the page: the indexation method for purchases before 21 September 1999, the exemption for assets bought before 20 September 1985, small business concessions, bonds whose gains are ordinary income, coins held in a crypto wallet account, property and other assets, a transfer to another person (which is a sale at market value), scrip-for-scrip rollovers and wash sales. Company, trust and super fund rules are not covered.

## 10. API

`GET /capital-gains?year=&member=`, `PUT /capital-gains/opening-losses?member=` (`financialYear`, `amount`, null to clear), `PUT /capital-gains/sales/:transactionId/method` (`method`). Owner-only. Settings live in `user_preferences.capital_gains_settings`, written only by these routes under a row lock, with ids held as values because a restore rewrites values, not keys.

## 11. Tests

Unit: the parcel fold (every row of section 2, conservation, the 12-month boundary, both methods, short positions), the year's arithmetic (examples 1 to 6), the loss chain, each status and gap, ownership refused before a write. Page: figures, withheld state, method and loss entry.
