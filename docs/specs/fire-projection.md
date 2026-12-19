# FIRE projection

Status: implemented (backend `backend/src/fire/`, page `/fire`).

A FIRE (financial independence, retire early) projection answers one question: in which year can this household stop working and still pay its way to the end of the projection, given Australian superannuation rules? It is a port of the owner's FIRE spreadsheet, with the year-by-year grid replaced by base figures plus dated changes, and every assumption editable.

## 1. Scope

- One or two people. Each has a birth date, outside-super investments, a super balance, a salary, other income, an employer super rate, a salary-sacrifice rate and a non-concessional rate.
- Household spending (excluding the mortgage), an optional mortgage, and dated changes to spending, salary or other income.
- Three nominal growth rates: while working, from FIRE until preservation age (the bridge), and once super can be reached.
- The owner's own tax brackets, Medicare levy, concessional cap, contributions tax, super earnings tax, franking rate, how the non-super return arrives (franked, unfranked, discounted gains, other gains, unrealised) and what share of a withdrawal is a capital gain.
- Saved scenarios (the spreadsheet's "Options"), stored as the inputs only. The projection is recomputed on every request, from the current calendar year.

Out of scope: Age Pension, transfer balance cap, bring-forward and carry-forward contributions, sequence-of-returns risk, bracket indexation, and reading the mortgage (or its offset accounts) from a Monize loan. Division 293, the Medicare levy surcharge and starting balances from picked accounts were added later (section 4a).

Nothing is fetched. The projection reads only its inputs, so it works offline and under the internet-lookups switch.

## 2. Invariants

- **FIRE-1 Today's dollars.** Every figure is real. Nominal rates are deflated with the Fisher equation, `(1 + nominal) / (1 + inflation) - 1`; a fixed nominal mortgage repayment is deflated by `(1 + inflation)^t`.
- **FIRE-2 Preserved super is not spent early.** No year before the oldest person's preservation year draws on super. A shortfall in such a year is reported as a shortfall.
- **FIRE-3 The test runs on opening balances.** FIRE is decided at the start of a year; from that year salary, employer super, salary sacrifice and non-concessional contributions are zero.
- **FIRE-4 No silent zero.** A FIRE year that is never reached is `null` (with `yearsToFire`, `ageAtFire` and `additionalSuperHelps` also `null`), never 0 or the last year. `fundsRunOutYear` is `null` only when every retired year was funded to the horizon (the oldest person's 100th year).
- **FIRE-5 Inputs are owned.** Defaults (`fire-defaults.ts`) seed a new scenario and nothing else; a saved scenario keeps what the owner chose. Defaults are the 2026-27 resident rates (0 / 15 / 30 / 37 / 45% at 18,200 / 45,000 / 135,000 / 190,000), 2% Medicare levy, 12% SG, 32,500 concessional cap, a preservation age of 60 (the statutory age for anyone born after 30 June 1964; cleared to `null` it follows the birth date).

## 3. The retirement test (each year t not yet retired)

With `P` the oldest person's preservation year, `E` the year they reach `superMustLastToAge`, and `need(y) = expenses(y) + mortgage(y) - sum(otherIncome(y) - tax(otherIncome(y)))`:

| Quantity | Definition |
|---|---|
| bridgeRequired | `sum over y in [t, P) of need(y) / (1 + rBridge)^(y - t + 1)`, floored at 0; 0 once `t >= P` |
| superRequired | `sum over y in [max(t, P), E) of need(y) / (1 + rRet)^(y - max(t, P) + 1)`, floored at 0; once `t >= E` the window runs to the horizon instead |
| superAtPreservation | `super(t) * (1 + rBridge)^(P - t)` (1 once `t >= P`) |
| bridgeOk | `nonSuper(t) >= bridgeRequired` |
| superOk | `superAtPreservation >= superRequired` |
| combinedOk | `(nonSuper(t) - bridgeRequired) * (1 + rBridge)^(P - t) + superAtPreservation >= superRequired` |

Retire when `bridgeOk && combinedOk`. `additionalSuperHelps` is `!superOk` in the FIRE year: the bridge was covered but super alone was short, so extra contributions would bring FIRE forward.

| bridgeOk | superOk | combinedOk | Retire | additionalSuperHelps |
|---|---|---|---|---|
| false | any | any | no | n/a |
| true | true | true | yes | false |
| true | false | true | yes | true |
| true | false | false | no | n/a |

## 4. A year's flows

Per person: employer = `min(cap, salary * SG)`; sacrifice = `min(cap - employer, salary * rate)`; non-concessional = `salary * rate`; taxable = `salary - sacrifice + otherIncome`; super receives `(employer + sacrifice) * (1 - contributionsTax) + nonConcessional`. A row reports the concessional contributions (`employer + sacrifice`), the contributions tax on them and the non-concessional contributions separately; `superContributions` is what lands.

Household cash = after-tax income minus non-concessional contributions, spending and the mortgage. A surplus is invested outside super, split by `firstPersonInvestmentShare`. A deficit is drawn from outside super (largest balance first), then from super once `t >= P`; what remains is the year's shortfall.

Each balance earns on its opening value plus half the year's net flow, at the phase's real rate (working, bridging, super accessible; the same rate for both pools). Outside-super earnings are taxed per person through that person's own brackets: the investment tax is `incomeTax(taxable + investmentIncomeTaxable) - incomeTax(taxable)` less the franking credits (`frankingCreditShare`; refundable, so the result can be negative), where `investmentIncomeTaxable` is the return's `taxableShare` (franked grossed up, unfranked and undiscounted gains whole, discounted gains halved, unrealised nil) plus half the gain a withdrawal realises (`withdrawalGainShare` of it). Each dollar is taxed at the rate of the bracket it lands in, not all at the top dollar's marginal rate. Super earnings are taxed at `superEarningsTaxRate`; a row reports growth before the tax (`superGrowthBeforeTax`), the tax (`superEarningsTax`) and growth after it (`superGrowth`).

## 4a. Starting balances

Each person's opening outside-super and super balances are the current value of the Monize accounts they pick (`nonSuperAccountIds`, `superAccountIds`) plus the amounts typed for holdings outside Monize (`nonSuperBalance`, `superBalance`). The value is `getLlmAccounts`' `balanceInDefaultCurrency`, the Accounts list figure (a brokerage at market value) in the reporting currency, read at projection time (`fire-linked-balances.ts`). An account picked twice, gone, unpriced or without a rate refuses the projection with a 400 naming it and the repair; it never counts as zero. The response carries `linkedBalances` and `currency`.

The Medicare levy surcharge (optional `medicareLevySurcharge`, off with hospital cover) and Division 293 (optional `division293`) are worked out after the year's investment return, because both test the whole taxable income: salary less sacrifice, other income, and the return's taxable part (`taxableShare`: franked dividends grossed up, unfranked income, half of discounted gains, other realised gains) plus half the gain realised on withdrawals. The surcharge charges the rate of the highest tier passed on that whole income, its test income adding salary sacrifice, a couple tested on combined income. Division 293 charges its rate on the lesser of concessional contributions and that income plus contributions over the threshold. Both are paid from the person's outside-super savings at year end, a deficit drawn from super once accessible, else a shortfall; `incomeTax` excludes them. A scenario saved before either existed leaves it out.

## 5. Missing data

There is no missing data at projection time: every input is required and validated (`FireInputsDto`), nullable fields (`mortgage`, `toYear`, `preservationAgeOverride`) must be sent as `null`, and the return mix must sum to 1 (`errors.fire.returnMixTotal`). A preservation age is the statutory table by birth date unless overridden.

## 6. Differences from the spreadsheet

- The spreadsheet tests a year after charging that year's super contributions and zeroes salary on a different flag; here the FIRE year has no salary and no contributions (FIRE-3). On the spreadsheet's worked example this moves FIRE from 2033 to 2034; super at preservation for a 2034 start matches the spreadsheet to the dollar (427,994).
- Discounted gains are taxed on half, and the gain in a withdrawal is taxed (the spreadsheet only let it move the bracket). Investment income is taxed through the brackets on top of the person's other income, not all at the marginal rate of its top dollar as the spreadsheet did.
- The growth rate after preservation applies to outside-super investments too, as the spreadsheet's label says.
- `need` nets other income after its tax and includes mortgage repayments year by year (the spreadsheet averaged them and discounted the mortgage balance).
- Super is per person but reachable from the oldest person's preservation year, as in the spreadsheet; for a couple with a large age gap this is optimistic.

## 7. Numerical example

Single person born 1978, from 2024: outside super 40,000, super 70,000, salary 180,000, SG 12%, salary sacrifice 15%, spending 80,000, inflation 4%, growth 8 / 5 / 3.5%, super to last to 80, cap 30,000, other income 35,000 from 2033 and 40,000 from 2045, spending 70,000 from 2048. Result: preservation age 60 (2038), FIRE 2034 at 56, bridge covered and super alone short (`additionalSuperHelps`), funds run out 2056 at 78.

## 8. Test matrix

`backend/src/fire/fire-projection.spec.ts`, `fire-tax.spec.ts`, `fire.service.spec.ts`, `dto/fire-inputs.dto.spec.ts`:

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
| Tax helpers | brackets, levy, franking credits, taxable share, preservation table boundaries, PMT |
| Validation | nullable fields required, bounds, at most two people, unknown fields refused |
