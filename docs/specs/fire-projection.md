# FIRE projection

Status: implemented (backend `backend/src/fire/`, page `/fire`).

A FIRE (financial independence, retire early) projection answers one question: in which year can this household stop working and still pay its way to the end of the projection, given Australian superannuation rules? It is a port of the owner's FIRE spreadsheet, with the year-by-year grid replaced by base figures plus dated changes, and every assumption editable.

## 1. Scope

- One or two people. Each has a birth date, outside-super investments, a super balance, a salary, other income, an employer super rate, a salary-sacrifice rate and a non-concessional rate.
- Household spending (excluding the mortgage), an optional mortgage, and dated changes to spending, salary or other income.
- Three nominal growth rates: while working, from FIRE until super is first reached (the bridge), and after.
- The owner's own tax brackets, Medicare levy, concessional cap, contributions tax, super earnings tax before and in retirement, transfer balance cap, capital gains rules (section 4b), Age Pension rates and thresholds (section 4c), minimum super withdrawals (section 4d), franking rate, how the non-super return arrives (franked, unfranked, discounted gains, other gains, unrealised) and what share of a withdrawal is a capital gain.
- Saved scenarios (the spreadsheet's "Options"), stored as the inputs only. The projection is recomputed on every request, from the current calendar year.

The outside-super return's income is taxed on its share of growth above inflation, not of nominal growth, which understates that tax. Out of scope: bring-forward and carry-forward contributions, sequence-of-returns risk, bracket indexation, the seniors and pensioners tax offset, a partner's death, and a future change to a loan's rate or repayment. Division 293, the Medicare levy surcharge and starting balances from picked accounts were added later (section 4a).

Nothing is fetched. The projection reads only its inputs, so it works offline and under the internet-lookups switch.

## 2. Invariants

- **FIRE-1 Today's dollars.** Every figure is real. Nominal rates are deflated with the Fisher equation, `(1 + nominal) / (1 + inflation) - 1`; a fixed nominal mortgage repayment is deflated by `(1 + inflation)^t`.
- **FIRE-2 Preserved super is not spent early.** No year before a person's own preservation year draws on that person's super. A shortfall no reachable balance covers is reported as a shortfall.
- **FIRE-3 The test runs on opening balances.** FIRE is decided at the start of a year; from that year salary, employer super, salary sacrifice and non-concessional contributions are zero.
- **FIRE-4 No silent zero.** A FIRE year that is never reached is `null` (with `yearsToFire`, `ageAtFire` and `additionalSuperHelps` also `null`), never 0 or the last year. `fundsRunOutYear` is `null` only when every retired year was funded to the horizon (the oldest person's 100th year).
- **FIRE-5 Inputs are owned.** Defaults (`fire-defaults.ts`) seed a new scenario; a saved scenario keeps what the owner chose. The exception is a rule the scenario was saved before the planner knew: the accumulation tax rate, the transfer balance cap, the minimum withdrawals, the capital gains rules and the Age Pension are filled in by `withRuleDefaults`, because their absence is not a choice. Defaults are the 2026-27 resident rates (0 / 15 / 30 / 37 / 45% at 18,200 / 45,000 / 135,000 / 190,000), 2% Medicare levy, 12% SG, 32,500 concessional cap, a preservation age of 60 (the statutory age for anyone born after 30 June 1964; cleared to `null` it follows the birth date).

## 3. The retirement test (each year t not yet retired)

Person `i` reaches their super in year `P_i` (birth year plus preservation age). `P` is the earliest of these, `L` the latest, `a = max(t, P)`, `E` the year the oldest person reaches `superMustLastToAge`, `rB` and `rR` the bridge and retirement rates, `xB` and `xR` the accumulation tax on a dollar of super in each phase (`superAccumulationTaxRate` times the nominal growth deflated a year), `g = (1 + rB)^(P - t)` (1 once `t >= P`), and `need(y) = expenses(y) + mortgage(y) - sum(otherIncome(y) - tax(otherIncome(y)))`, before any Age Pension.

| Quantity | Definition |
|---|---|
| lasts(from, to) | the smallest sum that pays for years `from` to `to - 1`: `R(to) = 0`, and `R(y)` the smallest `B >= 0` with `B * (1 + rR) + pension(y, B) >= need(y) + R(y + 1)` |
| untilFirstSuper | `sum over y in [t, P) of (need(y) - agePension(y)) / (1 + rB)^(y - t + 1)`, at its highest running total; 0 once `t >= P` |
| untilAllSuper | `lasts(a, L)` |
| superRequired | `lasts(a, E)`; once `t >= E` the window runs to the horizon instead |
| superByPerson(i) | `super_i(t)` times `(1 + rB - xB)` for each year from `t` to `P`, times `(1 + rR - xR) / (1 + rR)` for each year from `a` to `P_i` |
| superAtPreservation | the sum of `superByPerson` |
| firstSuper | the sum of `superByPerson` over those with `P_i <= a` |
| bridgeRequired | `untilFirstSuper + max(0, untilAllSuper - firstSuper) / g` |
| bridgeOk | `nonSuper(t) >= bridgeRequired` |
| superOk | `superAtPreservation >= superRequired` |
| combinedOk | `(nonSuper(t) - untilFirstSuper) * g + superAtPreservation >= superRequired` |
| lastsOk | the years `t` to `E - 1` (the horizon once `t >= E`), run one by one with section 4 from the balances at `t`, none with a shortfall |

`pension(y, B)` is section 4c's pension for a household holding `B` as year `y` opens (`fire-required.ts`). In `superRequired` the super of someone too young for it to be assessed is left out of `B`; in `untilAllSuper` it is not part of `B` at all. The pension must be the one the sum being tested would bring, not the one the household is on track for: working it from the expected balances asked a household with more super for more super, up to the figure with no pension at all. Holding a dollar more always leaves more at year end while the taper is below `1 + rR`, so the smallest sum is the only turning point. A plan close to the line can change its FIRE year by this: the earlier reading ran the household's balances down by investment tax as well, and so assumed a little more pension. `agePension(y)` before `P`, possible only with a preservation age set above the qualifying age, is read off a trial run of the household's own balances.

Each `R(y)` is never below 0, and `untilFirstSuper` takes the highest running total, because a later surplus, such as a pension above spending, cannot pay for an earlier year. For one person `P = L`, so `bridgeRequired` is `untilFirstSuper` alone.

Retire when `bridgeOk && combinedOk && lastsOk`. The first two are sums over the years that leave out tax on investments outside super, any retirement-phase super tax, minimum withdrawals and spending through the year, so a plan could pass them and still run out before `E`; `lastsOk` runs those years and refuses it. It is the test the analysis calls "lasts" (section 10). `additionalSuperHelps` is `!superOk` in the FIRE year (the bridge was covered but super alone was short, so extra contributions would bring FIRE forward), or true when an earlier year passed both sums and ran short only once everyone could reach super.

Given `lastsOk` (false never retires):

| bridgeOk | superOk | combinedOk | Retire | additionalSuperHelps |
|---|---|---|---|---|
| false | any | any | no | n/a |
| true | true | true | yes | false |
| true | false | true | yes | true |
| true | false | false | no | n/a |

## 4. A year's flows

Per person: employer = `min(cap, salary * SG)`; sacrifice = `min(cap - employer, salary * rate)`; non-concessional = `salary * rate`; taxable = `salary - sacrifice + otherIncome`; super receives `(employer + sacrifice) * (1 - contributionsTax) + nonConcessional`. A row reports the concessional contributions (`employer + sacrifice`), the contributions tax on them and the non-concessional contributions separately; `superContributions` is what lands.

Household cash = after-tax income plus the Age Pension minus non-concessional contributions, spending and the mortgage. A surplus is invested outside super, split by `firstPersonInvestmentShare`. Minimum withdrawals (section 4d) are cash too. A deficit is drawn from outside super (largest balance first), then from the super of whoever has reached their own preservation year (largest first); what remains is the year's shortfall.

Tax beyond what one person has left outside super is paid from the other's outside super, then reachable super. Each balance earns on its opening value plus half the year's net flow, at the phase's real rate (working, bridging, super accessible; the same rate for both pools). Outside-super earnings are taxed per person through that person's own brackets: the investment tax is `incomeTax(taxable + investmentIncomeTaxable) - incomeTax(taxable)` less the franking credits (`frankingCreditShare`; refundable, so the result can be negative), where `investmentIncomeTaxable` is the return's `taxableShare` (franked grossed up, unfranked and undiscounted gains whole, discounted gains halved, unrealised nil) plus the taxable gain a withdrawal realises; section 4b gives both under indexation. Each dollar is taxed at the rate of the bracket it lands in, not all at the top dollar's marginal rate. Super earnings, before inflation is taken off, are taxed at `superAccumulationTaxRate` (15% to start with) until the person is in pension phase: past their preservation age and either retired or 65. In that first year super above `transferBalanceCap` stays in accumulation, tested once; the rest is taxed at `superEarningsTaxRate` (0 to start with) however far it grows. Withdrawals beyond the minimum come out of the accumulation part first. A row reports growth before the tax (`superGrowthBeforeTax`), the tax (`superEarningsTax`) and growth after it (`superGrowth`).

## 4a. Starting balances

Each person's opening outside-super and super balances are the current value of the Monize accounts they pick (`nonSuperAccountIds`, `superAccountIds`) plus the amounts typed for holdings outside Monize (`nonSuperBalance`, `superBalance`). The value is `getLlmAccounts`' `balanceInDefaultCurrency`, the Accounts list figure (a brokerage at market value) in the reporting currency, read at projection time (`fire-linked-balances.ts`). An account picked twice, gone, unpriced or without a rate refuses the projection with a 400 naming it and the repair; it never counts as zero. The response carries `linkedBalances` and `currency`.

The Medicare levy surcharge (optional `medicareLevySurcharge`, off with hospital cover) and Division 293 (optional `division293`) are worked out after the year's investment return, because both test the whole taxable income: salary less sacrifice, other income, and the return's taxable part (`taxableShare`: franked dividends grossed up, unfranked income, half of discounted gains, other realised gains) plus half the gain realised on withdrawals. The surcharge charges the rate of the highest tier passed on that whole income, its test income adding salary sacrifice, a couple tested on combined income. Division 293 charges its rate on the lesser of concessional contributions and that income plus contributions over the threshold. Both are paid from the person's outside-super savings at year end, a deficit drawn from super once accessible, else a shortfall; `incomeTax` excludes them. A scenario saved before either existed leaves it out.

## 4b. Capital gains (`fire-cgt.ts`)

With `capitalGains.indexationFrom2027` on, gains follow the law from 1 July 2027 (Treasury Laws Amendment (Tax Reform No. 1) Act 2026): a gain accrued before that date keeps the 50% discount, a later gain is taxed on what is left after the cost base is indexed, and the tax on a later gain is at least `minimumTaxRate` of it.

- Each person's holdings start with a cost base of `balance * (1 - withdrawalGainShare)`. Until the changeover the cost is not indexed, so in today's dollars it loses a year's inflation each year.
- In the 2027 row the holdings are revalued at mid-year. The gain to then is set aside as `earlierGain`, a fixed nominal sum that inflation shrinks; the value becomes the cost base, which indexation holds constant in today's dollars.
- Selling a fraction `f` realises `f * earlierGain`, half taxable, and `f * max(0, value - costBase)`, all taxable. Purchases and reinvested taxable returns raise the cost base; tax paid from the holdings lowers it in proportion, without a gain of its own.
- The return's `discountedGains` part is halved before the changeover, half each way in 2027, and whole after it. The projection's return is already net of inflation, as an indexed gain is.
- Minimum tax: `max(0, minimumTaxRate * later gain - income tax the gain added)`, the income tax worked without the Medicare levy and before franking credits. Nobody paid any Age Pension that year pays it. It is part of `investmentTax`.
- A projection starting after 2027 treats the whole opening gain as a later one, which overstates its tax.

With it off, every withdrawal realises `withdrawalGainShare` as gain and half is taxable in every year.

## 4c. Age Pension (`fire-age-pension.ts`)

Figures are a year, in today's dollars, starting at the rates of 20 September 2026: full pension 32,180.20 single and 48,516 for a couple; assets free areas 333,000 / 499,000 for homeowners and 600,000 / 766,000 otherwise; 7.8 cents lost per dollar over; income free areas 5,876 / 10,296; 50 cents lost per dollar over; deeming at 1.75% to 66,800 / 110,600 and 3.75% above; Work Bonus 7,800; qualifying age 67. All are the owner's to change.

- `rate = max(0, min(assets test, income test))` on the household's opening balances. Two people are tested as a couple, and each who has reached the qualifying age gets half.
- Assets: investments outside super, `otherAssets`, and the super of anyone past the qualifying age or in pension phase. Income: deemed income on those financial assets, other income and salary less the Work Bonus.
- `otherAssets` is the amount typed plus the current value of the Monize accounts picked in `otherAssetAccountIds` (section 4a's value), for property, other and loan accounts, none of it deemed. A loan is negative, so it comes off; the total, typed amount included, never goes below zero. Loans are netted against these assets as a whole, so one larger than its own asset also reduces the others, which the law does not allow. The figure is held level in today's dollars and a loan is not paid down. Picked bank, cash, investment and crypto accounts are money instead: the server puts them in `otherFinancialAssets`, which both tests count and deeming applies to, each floored at zero and with no loan netted against them. They are held level in today's dollars; the plan does not spend them (money it should spend is picked under a person). Super fund accounts are not offered here.
- `homeAccountId` and `exemptAccountIds` are left out of the test and never valued. A home makes the household homeowners. The exemptions the form names (the home with up to 2 hectares, prepaid funerals, aged care refundable deposits) are from Services Australia and the Social Security Guide 4.6.2.10; which accounts are exempt is the owner's to say.
- An account counts in one place only: picked twice, here or under a person, it refuses the projection (`errors.fire.accountPickedTwice`). With the Age Pension switched off these picks are ignored.
- A row reports what was counted as `agePensionAssets`, 0 while nobody has reached the qualifying age.
- It is paid into the year's cash untaxed. A full pensioner owes no tax after the seniors offset, which is not modelled, so a part pensioner with much other income is shown slightly too little tax.

## 4d. Minimum super withdrawals (`fire-super-minimum.ts`)

Super in pension phase must pay out at least a share of its balance every year, by age: 4% under 65, 5% from 65, 6% from 75, 7% from 80, 9% from 85, 11% from 90 and 14% from 95 (ATO, "Payments from super", 2023-24 onwards; `superMinimumWithdrawals`, the owner's to change).

- `minimum = rate(age) * (super - accumulation part)` on the opening balance, once the person is in pension phase as section 4 defines it. What the transfer balance cap keeps in accumulation has no minimum. The law tests the balance and age at 1 July and rounds to $10; the planner uses the calendar year's opening balance and the age in the year, unrounded.
- It pays the household's bills before anything outside super is sold. What the bills leave is invested outside super like any surplus, where its earnings are taxed and the Age Pension still counts it.
- A row reports it as `superMinimumWithdrawal`, part of `superWithdrawals`.

## 4e. Home loans from Monize (`fire-home-loans.ts`)

`homeLoanAccountIds` names loan and mortgage accounts repaid as well as the typed `mortgage`. Each is read at projection time: what is owed (the account's balance), the annual rate in force today (the rate history, else the account's rate), the repayment in force today (`datedAnnuityPayment`, INV-LOAN-009: a rate change's own repayment plus the standing extra, else `paymentAmount`, which includes it) and `paymentFrequency`, and the money in its offset accounts today. A foreign-currency loan is converted at the balance's rate. A loan with nothing owing adds nothing. One still owing without a rate, repayment or frequency, or one that is no longer a loan or mortgage, refuses the projection naming it; it is never taken as zero.

Each year makes the loan's own number of instalments: interest is `max(0, owing - offset) * rate / periodsPerYear`, then the repayment (or what is left) is paid. The year's total is deflated as the typed mortgage is. The rate, repayment and offset are held at today's figures, a first projection year counts a full year's instalments, and interest is charged per instalment rather than daily. A loan whose repayment does not cover its interest is paid to the end of the projection. An account can be a home loan or be counted or exempt elsewhere, not both. Interest-only and linear mortgages are refused. Fee lines are not included, and Canadian semi-annual compounding is not applied. An offset account also picked under a person is money the plan can spend, but the part offsetting the loan earns no growth and pays no tax: in each year, `min(picked offset balances, offset balance, owing as the year opens in today's dollars)`, shared between people by what each picked, is left out of the year's earnings. It ends when the loan is paid off. The idle money keeps its value in today's dollars. The interest and the idle amount stay as worked out on today's offset balance even if the plan later spends that money, so the person's other investments then earn on that much less. Only the offset accounts of loans picked from Monize are recognised, and not offset money typed in as a figure. The sums that test whether a year can be FIRE do not leave it out; the year-by-year run that must also pass does.

## 5. Missing data

There is no missing data at projection time: every input is required and validated (`FireInputsDto`), apart from the optional rules `withRuleDefaults` fills in; nullable fields (`mortgage`, `toYear`, `preservationAgeOverride`) must be sent as `null`, and the return mix must sum to 1 (`errors.fire.returnMixTotal`). A preservation age is the statutory table by birth date unless overridden.

## 6. Differences from the spreadsheet

- The spreadsheet tests a year after charging that year's super contributions and zeroes salary on a different flag; here the FIRE year has no salary and no contributions (FIRE-3). On the spreadsheet's worked example this moves FIRE from 2033 to 2034 on the sums (2035 once the years are run, section 7); super at preservation for a 2034 start matches the spreadsheet to the dollar (427,994).
- Discounted gains are taxed on half, and the gain in a withdrawal is taxed (the spreadsheet only let it move the bracket). Investment income is taxed through the brackets on top of the person's other income, not all at the marginal rate of its top dollar as the spreadsheet did.
- The growth rate after preservation applies to outside-super investments too, as the spreadsheet's label says.
- `need` nets other income after its tax and includes mortgage repayments year by year (the spreadsheet averaged them and discounted the mortgage balance).
- Each person's super waits for their own preservation year; the spreadsheet opens both at the oldest person's.
- The spreadsheet has no tax on super earnings, halves every gain, pays no Age Pension and forces no withdrawal. Its worked example below is run with those rules.

## 7. Numerical example

Single person born 1978, from 2024: outside super 40,000, super 70,000, salary 180,000, SG 12%, salary sacrifice 15%, spending 80,000, inflation 4%, growth 8 / 5 / 3.5%, super to last to 80, cap 30,000, other income 35,000 from 2033 and 40,000 from 2045, spending 70,000 from 2048, super earnings untaxed, the 50% discount throughout, no Age Pension and no minimum withdrawals. Result: preservation age 60 (2038), the sums first pass in 2034, but run year by year that is 21,981 short in 2057, before 80, so FIRE is 2035 at 57, bridge covered and super alone short (`additionalSuperHelps`); super closes 2057 with 130,289 and funds run out in 2061.

## 8a. Actual spending (`GET /fire/spending`)

Fills yearly spending from the owner's records. The window is whole months only: up to 12, ending last month, starting no earlier than the first month recorded from its first day; no such month answers `window: null`. The categories are the Spending by Category report's, not rolled up to parents, so the planner and the report agree on what spending is (transfers and void rows are out). A currency with no rate is named in `missingCurrencies` and the form says its spending is left out. The reader unticks what will not recur; the year's figure is the sum of the rest times 12 over the months, to the whole dollar. Nothing is written until the reader uses the figure and saves.

## 8. Test matrix

`backend/src/fire/fire-projection.spec.ts`, `fire-rules.spec.ts`, `fire-cgt.spec.ts`, `fire-age-pension.spec.ts`, `fire-tax.spec.ts`, `fire.service.spec.ts`, `dto/fire-inputs.dto.spec.ts`, `fire-tracking.service.spec.ts` and `backend/test/integration/fire-tracking.integration.spec.ts`:

| Case | Asserts |
|---|---|
| Spreadsheet example | FIRE year, age, preservation, superAtPreservation 427,994, phases |
| FIRE year | salary and contributions stop (FIRE-3) |
| Never reached | every FIRE field `null` (FIRE-4), working shortfall without a super draw (FIRE-2) |
| Already reached | FIRE in the start year, `yearsToFire` 0 |
| Bridge short | no super withdrawal before preservation, shortfall recorded (FIRE-2) |
| Super drawn | after preservation; run-out year and age |
| Concessional cap | employer plus sacrifice capped |
| Adjustments | inclusive window, open end, negative amounts |
| Mortgage | fixed nominal repayment deflated, ends when paid (FIRE-1) |
| Couple | surplus split, largest balance drawn first |
| Super tax by phase | 15% then nil, the cap tested once, accumulation drawn first, older scenarios get the rules |
| Super by age | the younger person's super waits, and bridges only with the older's |
| Capital gains | halved before 1 July 2027, split in 2027, indexed after, minimum tax and its exemption |
| Age Pension | each test by hand, the published cut-offs, half rate for one partner, need net of it, super needed the same whatever is held (`fire-required.spec.ts`) |
| Minimum withdrawals | every age group, bills paid from it first, surplus invested, pension phase only, own rates |
| Spending window | whole months only, twelve at most, none yet is `null`; transfers and voids out (integration) |
| Progress | one row a month updated in place, changed assumptions marked, refusals named, removed with its scenario (integration) |
| Life stages and analysis | sums done by hand with no growth or tax: each target, the coast year, crash order, one-offs in and after the bridge (`fire-analysis.spec.ts`) |
| Plan's withdrawal rate | by hand with no growth, the same on both pages, the most that survives every past run and a dollar more that does not, none held, none long enough |
| Tax helpers | brackets, levy, franking credits, taxable share, preservation table boundaries, PMT |
| Validation | nullable fields required, bounds, at most two people, unknown fields refused |

## 9. FIRE year over time (`POST /fire/progress`)

`fire_progress` holds one row per saved scenario per calendar month: the FIRE year, the year the money runs out, and a hash of the assumptions. The unique index on `(scenario_id, month)` is what keeps it to one; recording again in the month updates that row, so a month ends on its last answer. Opening the planner records, as does saving a scenario; a month in which the planner is not opened has no row and none is made up. A month whose hash differs from the one before is marked, because its movement is then partly the reader's own change. A scenario that cannot be projected (an account that cannot be valued) is not recorded and is named with the reason. Rows go with their scenario, and are in the backup.

## 10. Life stages and the advanced analysis

**Life stages** are part of a scenario and so of the main projection. `partTimeYears` with each person's `partTimeSalary`: gross pay for that many years from the FIRE year. It is taxed, brings the employer's super and no voluntary contribution, and comes off what those years need; `fireYear` then means the year full-time work stops. The super it earns is left out of `superRequired` and `combinedOk`, which errs late. `oneOffAmounts`: untaxed money added to savings outside super in its year. The test nets a one-off only against its own and later years (`peak`, the highest running present value), and carries what the bridge leaves over into the super years (`total`).

**The analysis** (`POST /fire/analysis`, `fire-analysis.ts`) takes the inputs, the year full-time work stops (`null` = the FIRE year; none reached answers `analysis: null`) and three settings. It writes nothing. Every answer runs the projection's own years through `fire-model.ts`, taxes and Age Pension included. "Lasts" means no year goes short from the retirement year to the age super must last to, or to the horizon when retiring after that. The FIRE year is the first that also passes this (section 3). Years before the retirement year always earn the expected rate.

| Answer | How |
|---|---|
| Crash | everything invested falls by `crashFall` before inflation in the retirement year, or 5 or 10 years later; other years as expected |
| Inflation shock | from the retirement year, `shareOfShares` earns MSCI World (gross, US dollars) after US CPI for 2022, 2023 and 2024, then the expected rate; the rest keeps pace with inflation for those years (`INFLATION_SHOCK`). Tax still works from the scenario's `inflationRate`, not the shock's, and the part not in shares is not marked down |
| Past markets | each run of consecutive years since 1950 long enough for the plan: `shareOfShares` earns that year's Australian share return after that year's inflation, the rest keeps pace with inflation. Runs are never wrapped or shortened; with none long enough the page says so |
| Random | 1,000 runs, each year (1 + the phase's real rate) times exp(`volatility` x z), so the median year is the owner's rate. Fixed seed: the same question repeats its answer |
| Rate by chance until preservation | the same futures and chances, judged only on the years before the first person can reach super; `null` when super is open as work stops |\n| Extra savings, extra today, FIRE number | the smallest whole dollar that lasts, by bisection up to 10 million; `null` beyond it |
| FIRE number | the total needed at the retirement year, inside and outside super in the proportions the plan expects |
| Most spending | the largest yearly spending from the retirement year, before dated changes |
| Plan's withdrawal rate | most spending over the total held as the retirement year opens; the projection's `summary` answers it for the FIRE year (`null` when never reached). Spending counts what the Age Pension, other income and one-off amounts pay for, and leaves out the home loan and dated changes, which are paid on top |
| Rate by chance of lasting | the same with the largest spending that lasts in at least 99%, 95%, 90%, 80% and 50% of the random runs, for the same futures |
| Past markets rate | the same with the largest spending that lasts through every past-market run; `null` with none long enough |
| Coast FIRE | the first year from which surplus pay can be spent and voluntary contributions stopped, employer super going on, with no year short |

In a year the return is below inflation nothing is paid out as dividends or realised gains, so a loss earns no tax refund outside super and claws back no franking credit; after 2027 holdings worth less than their indexed cost net that loss off the earlier gain. A fund's loss does lower its tax, as a credit against later earnings would. Super that falls while being drawn to nothing leaves what it could not pay as a shortfall.

Known limits: Australian share figures before 1980 differ between sources and editions differ by up to five points in 1992-2000; index returns are before fees; random years are independent, so long slumps are rarer than in the past sequences.
