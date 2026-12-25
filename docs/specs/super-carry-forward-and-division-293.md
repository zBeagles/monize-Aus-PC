# Carry-forward concessional cap and Division 293

Status: requested by the owner 2026-12-23, built 2026-12-25. Written per `docs/financial-calculation-contract.md` section 9. Builds on `docs/specs/superannuation.md` and `docs/specs/tax-estimate.md`. Australian resident individuals only.

## 1. Legislated figures

Read from the ATO on 2026-12-24 ([caps](https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/contributions-caps), [Division 293](https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-293-tax-on-concessional-contributions-by-high-income-earners)). Held in code, keyed by the year each financial year ends in, one row added each year.

| Financial years | Concessional cap |
|---|---|
| FY2018 to FY2021 | 25,000 |
| FY2022 to FY2024 | 27,500 |
| FY2025, FY2026 | 30,000 |
| FY2027 | 32,500 |

Carry-forward: unused amounts count from FY2019, last five years, and may be used from FY2020 by a person whose total super balance was under 500,000 on the previous 30 June. Division 293: 15%, threshold 250,000 from FY2018 (earlier years are not worked out here).

The page's one editable concessional cap stays the override for the year in progress; a past year uses the legislated figure, so changing this year's cap never rewrites history.

## 2. Carry-forward

Per person (the owner of the fund's account). For each year from FY2019:

- `unused = max(0, cap - concessional)`, where `concessional` is that person's recorded total.
- A year over its cap draws the excess from the unused amounts of the five years before it, oldest first, only if the person was under the balance test that year. What cannot be drawn is excess contributions.
- An amount not drawn expires after five years.

Two facts the ledger cannot supply, both owner-entered per person and year:

- **Total super balance** on 30 June before the year. The Superannuation page shows the recorded opening balances of the year as a hint when all are known, never using them silently: super outside Monize counts too.
- **Concessional contributions** of a year, as ATO online services shows them. They replace the recorded figure for that year, and are what to enter for years the records do not cover. Contributions are asked for, not the unused amount: ATO's unused figure is already net of later use, and the ledger could not tell which draws it includes.

A year still running is unknown unless its contributions are entered, and the rows of the year being estimated are read only up to today when the estimate is projected.

**Unknown is not zero.** A past year with no recorded contributions and no entered contributions is unknown, not a whole unused cap. So is a year whose records begin part way through it, and a year with a fund in another currency. A past year over its cap with no balance entered leaves what it drew unknown. While any of the five years is unknown, the available cap is `null`; the known part is a separate field, and the page names the years to enter.

Available cap = the year's cap + unused amounts from the five years before, when the balance test is met; the year's cap alone when it is not. With no balance entered the page says the test cannot be checked and shows both.

### Example (FY2027, balance on 30 June 2026 of 400,000)

| Year | Cap | Contributed | Unused | After FY2026 draws 10,000 |
|---|---|---|---|---|
| FY2022 | 27,500 | 20,000 | 7,500 | 0 |
| FY2023 | 27,500 | 27,500 | 0 | 0 |
| FY2024 | 27,500 | 10,000 | 17,500 | 15,000 |
| FY2025 | 30,000 | 30,000 | 0 | 0 |
| FY2026 | 30,000 | 40,000 | 0 | 0 |

Available in FY2027: 32,500 + 15,000 = **47,500**. With a balance of 500,000 or more: 32,500.

## 3. Division 293 in the Tax Estimate

`income = taxable income + reportable fringe benefits + net investment loss`. Reportable super is not added here, because the contributions are added next.

`tax = 15% x min(contributions, max(0, income + contributions - 250,000))`, to the cent.

`contributions` is the person's recorded concessional total for the year, less any amount over their available cap. It is scaled with the other recorded figures when the year is projected. The estimate's answers get a figure to replace it with, for super not recorded in Monize and for defined benefit funds, whose notional contributions only the fund knows.

It is a separate ATO assessment. The estimate returns it as `division293`, in neither the total tax nor the balance, and shows it on its own card with a note that it is billed separately.

| Taxable income + benefits + loss | Contributions | Tax |
|---|---|---|
| 240,000 | 15,000 | 750.00 |
| 260,000 | 30,000 | 4,500.00 |
| 200,000 | 25,000 | 0.00 |

Contributions are unknown when nothing is recorded or typed, and when the recorded total is over the cap while the available cap is unknown. The tax is then `null`, never zero, and the page asks for the figure when income plus the recorded contributions passes 250,000, or, with nothing recorded, when income is above 200,000. Years before FY2018 have no Division 293 line.

## 4. Not modelled

Excess concessional contributions (added to assessable income with a 15% offset) and excess non-concessional contributions; the non-concessional bring-forward rule; Division 296; the transfer balance cap; unused amounts before FY2019 (there are none).

## 5. Where it is read

Contributions come from the same category totals as the Superannuation summary (`SuperannuationService.contributionHistory`), grouped by year.
