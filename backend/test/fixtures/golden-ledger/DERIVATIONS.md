# Answer sheet checksums

Each `expected*.json` below is a hand-derived answer sheet. `src/common/golden-ledger-derivations.guard.spec.ts` fails when a sheet no longer matches the checksum on its row, or when a sheet has no row. So a figure cannot change without this file changing too: edit the derivation in the section for that slice, then replace the checksum with the one the failure prints. A checksum copied across without the derivation having been read defeats the point; a reviewer should see both in the diff.

| Answer sheet | SHA-256 (first 16) |
| --- | --- |
| expected-bills.json | 520a57f07054ec56 |
| expected-fire-couple-late.json | ec389ee0a1e8217a |
| expected-fire-couple-pension.json | c21f4f2d53f84393 |
| expected-fire-couple-supertax.json | be646952206eeaad |
| expected-fire-couple.json | 31745e5288af6d7b |
| expected-fire.json | 3b0d354adef3a655 |
| expected-franking.json | 532c601f309d0c81 |
| expected-loan-periods.json | 2c70d745e3a7898d |
| expected-loan.json | c8a1740c7df54eb8 |
| expected-super.json | 16d6b7dcae1ed71b |
| expected-tax.json | d9fb6f51ea89ae07 |
| expected-trades.json | c82cf27e4178648d |
| expected-usd.json | 11513e1cc05c3d08 |
| expected.json | a1f5f88eb0238970 |

# Golden ledger derivations (slice 1: banking)

Status: DRAFT. Every figure below is worked by hand from `ledger.json`, in AUD, as of 2026-07-15. Nothing here was read from the app. Each disagreement found when the app is first compared is settled by Beagle before this file is frozen. Financial year (FY) runs 1 July to 30 June.

## Account balances

- Everyday: 5,000.00 opening + 4,000.00 (t1) - 150.00 (t2) - 1,200.00 (t3 transfer out) - 300.00 (t6 split, whole amount leaves the account) - 100.00 (t7) = **7,250.00**.
- Savings: 20,000.00 opening + 1,200.00 (t3 transfer in) = **21,200.00**.
- Credit Card: 0.00 opening - 80.00 (t4); t5 is VOID and moves no balance (INV-TRANSFER-001) = **-80.00**.
- Net worth: 7,250.00 + 21,200.00 - 80.00 = **28,370.00**.

## Spending by category

The transfer t3 is not spending. The split t6 counts per split line. VOID t5 is excluded.

- Groceries: 150.00 (t2) + 200.00 (t6 line) = **350.00**. Household: **60.00**. Pets: **40.00**. Dining: 80.00 (t4) = **80.00**. Fuel: **100.00**.
- FY2025-26 (to 30 June 2026): groceries 350.00, household 60.00, pets 40.00, dining 80.00 = 530.00 expenses. t6 on 2026-06-30 is inside this year.
- FY2026-27 (from 1 July 2026): fuel 100.00 (t7 on 2026-07-01, the first day).

## Income against expenses

- FY2025-26: income 4,000.00, expenses 530.00, net **3,470.00**.
- FY2026-27: income 0.00, expenses 100.00, net **-100.00**.

## Scenarios (enter a value, expect a change)

1. Enter 250.00 Groceries on Everyday dated 2026-07-10: Everyday 7,250.00 - 250.00 = **7,000.00**; net worth **28,120.00**; FY2026-27 groceries **250.00**, fuel 100.00.
2. Mark t4 VOID: the card moves from -80.00 to **0.00** (a VOID row moves no balance); net worth 28,370.00 + 80.00 = **28,450.00**; dining **0.00**.

## Not yet derived

Home loan with offsets, ASX trades, super, USD, scheduled bills, tax-year summary and FIRE scenarios. Each needs its rules read from `docs/financial-semantics.md`, `docs/specs/loan-offset-accounts.md`, `docs/specs/fire-projection.md` and the super spec, and Beagle's review, before a figure is written.

# Slice 2: home loan with offset accounts (daily accrual)

Status: DRAFT, same rules as slice 1. Files: `ledger-loan.json`, `expected-loan.json`. Beagle chose (2026-12-19) daily accrual as the target and instalments paid from an offset account.

**Known gap.** The app today prices interest once per instalment (annual rate / 12 on the debt less offsets at the instalment date; `docs/specs/loan-offset-accounts.md` section 4). A check against these figures fails until the app accrues daily. That is a separate change needing its own spec, not part of this plan's PR.

## Rules used

- Daily rate = annual rate / 100 / 365 = 0.06 / 365 (actual days over 365).
- Each day's interest = (debt - offset) x daily rate, with offset = sum over linked accounts of max(0, balance), so an overdrawn account offsets nothing (`docs/specs/loan-offset-accounts.md` section 3).
- Interest is added up over the days from the previous instalment date (or the loan's opening date) up to but not including the instalment date, then charged on the instalment date, rounded once to the cent.
- The payment (2,500.00) comes out of Offset B on the instalment date, so Offset B falls and the debt falls by payment less interest from that day on.

## Instalment 1: 2026-06-15 (14 days, 1 to 14 June)

Debt 400,000.00; offsets A 30,000.00 + B 10,000.00 + C 0.00 = 40,000.00. Interest = 360,000.00 x 0.06 x 14 / 365 = 302,400.00 / 365 = 828.4932, which is **828.49**. Principal 2,500.00 - 828.49 = **1,671.51**. Debt after **398,328.49**. Offset B after the payment **7,500.00**.

## Instalment 2: 2026-07-15 (30 days, 15 June to 14 July)

Offsets A 30,000.00 + B 7,500.00 = 37,500.00. Interest = (398,328.49 - 37,500.00) x 0.06 x 30 / 365 = 360,828.49 x 1.8 / 365 = 1,779.4282, which is **1,779.43**. Principal **720.57**. Debt after **397,607.92**. Offset B after the payment **5,000.00**.

## Same loan with no offsets (for interest saved)

1. 400,000.00 x 0.06 x 14 / 365 = 920.5479, **920.55**; debt after 400,000.00 - (2,500.00 - 920.55) = 398,420.55.
2. 398,420.55 x 0.06 x 30 / 365 = 1,964.8137, **1,964.81**; debt after 397,885.36.

Interest saved: first 920.55 - 828.49 = **92.06**; second 1,964.81 - 1,779.43 = **185.38**; both **277.44**.

## Cap

An offset larger than the debt (debt 200,000.00, offset 250,000.00) charges **0.00** for every day, never a negative amount.

## Scenario

Enter a 20,000.00 deposit into Offset A dated 2026-06-20. Instalment 1 is unchanged. Instalment 2: 5 days (15 to 19 June) at offsets 37,500.00 and 25 days (20 June to 14 July) at offsets 57,500.00. Interest = 360,828.49 x 0.06 x 5 / 365 + 340,828.49 x 0.06 x 25 / 365 = 296.5690 + 1,400.6674 = 1,697.2364, which is **1,697.24**. Principal **802.76**. Debt after **397,525.73**.

## Assumptions to confirm when the app first accrues daily

- 365 days in every year, including a leap year (actual/365).
- A day's interest uses that day's balances, and a payment on the instalment date reduces the balance from that day onward.
- Interest is rounded once per instalment, not per day.

# Slice 3: superannuation, two people, super year 2026-27

Status: DRAFT, same rules as slice 1. Files: `ledger-super.json`, `expected-super.json`. Source rules: `docs/specs/superannuation.md` sections 3, 4, 5 and 5a. Caps 32,500.00 concessional and 130,000.00 non-concessional, as the spec's defaults for 2026-27. Super year is 1 July to 30 June, named by the year it ends in, so 2026-27 is `financialYear=2027`.

## The people and funds

Alex owns Alex Super 1 and Alex Super 2. Sam owns Sam Super. Savings is an ordinary account outside every fund. Caps are per person and never added across people (spec section 5a).

## Rows (July to December 2026, on the 15th of each month)

- Alex Super 1: employer 1,500.00 and salary sacrifice 500.00 a month; fees -10.00, insurance -40.00 and contributions tax -300.00 a month; after-tax contribution 5,000.00 on 2026-09-01; 2,000.00 transferred in from Savings on 2026-10-01 with no category; a VOID employer row of 1,500.00 on 2026-12-20; a 10,000.00 rollover in from Alex Super 2 on 2026-12-01.
- Alex Super 2: employer 25,000.00 on 2026-11-01; the 10,000.00 rollover out on 2026-12-01.
- Sam Super: employer 1,200.00 and fees -10.00 a month; one employer row of 1,200.00 on 2026-06-30 (the previous super year).

## Fund balances

- Alex Super 1: 100,000.00 opening + 9,000.00 employer + 3,000.00 salary sacrifice - 60.00 fees - 240.00 insurance - 1,800.00 tax + 5,000.00 after-tax + 2,000.00 transfer + 10,000.00 rollover = **126,900.00**. The VOID row moves nothing.
- Alex Super 2: 50,000.00 + 25,000.00 - 10,000.00 = **65,000.00**.
- Sam Super: 80,000.00 + 1,200.00 (30 June) + 7,200.00 - 60.00 = **88,340.00**.
- Savings: 50,000.00 - 2,000.00 = **48,000.00**.

## 2026-27 summary

Roles are the signed sum of rows carrying the category, VOID excluded.

- **Alex concessional:** employer 9,000.00 + 25,000.00 = 34,000.00, plus salary sacrifice 3,000.00 = **37,000.00**; remaining 32,500.00 - 37,000.00 = **-4,500.00** (4,500.00 over).
- **Alex non-concessional:** **5,000.00**; remaining **125,000.00**.
- **Alex deductions:** fees 60.00 + insurance 240.00 + tax 1,800.00 = **2,100.00**.
- **Alex uncategorised transfers in:** the 2,000.00 from Savings, **1 row, 2,000.00**, not counted towards any cap. The rollover between Alex's own two funds is neither a contribution nor an uncategorised transfer.
- **Sam concessional:** 6 x 1,200.00 = **7,200.00**; remaining **25,300.00**. The 30 June row is in the previous year and not counted. Non-concessional **0.00**, remaining **130,000.00**. Deductions **60.00**. Uncategorised transfers in **0 rows**.
- Added together as one household the concessional figures would read 44,200.00 against 65,000.00 and hide Alex's 4,500.00 excess, so the figures are never combined.

## 2025-26 summary

Sam concessional **1,200.00**, remaining **28,800.00** (the 30 June row). A past year uses its legislated concessional cap, 30,000.00 for 2025-26 (`docs/specs/super-carry-forward-and-division-293.md` section 1), not the current setting: 30,000.00 - 1,200.00. Alex has nothing that year.

## Scenarios

1. Enter a 5,000.00 salary sacrifice into Alex Super 1 dated 2026-12-15: Alex concessional 37,000.00 + 5,000.00 = **42,000.00**, remaining **-9,500.00**; Alex Super 1 becomes **131,900.00**.
2. Give the 2,000.00 uncategorised transfer the After-tax category: Alex non-concessional 5,000.00 + 2,000.00 = **7,000.00**, remaining **123,000.00**; uncategorised transfers in **0 rows, 0.00**.

## Assumptions to confirm when the app is first compared

- Contributions are booked on the cash half of a cash/brokerage pair, which the loader (G2) creates for each fund; the fund balance is both halves added.
- Contributions tax is recorded as a monthly 300.00 row (15 percent of the 2,000.00 concessional deposit) in the tax category, as the fund deducts it; the app does not compute it.
- No investments are held, so each fund's value is its cash.

# Slice 4: FIRE planner, the spreadsheet's Option 1

Status: DRAFT. Files: `ledger-fire.json` (the inputs), `expected-fire.json`. Rules: `docs/specs/fire-projection.md`. Unlike slices 1 to 3 only part of this can be worked by hand, so every figure in `expected-fire.json` names its source: **SPREADSHEET** (Beagle's own spreadsheet, the independent truth), **HAND** (worked below from the spec's rules) or **SPEC** (stated in the spec as the engine's result, so not independent).

The scenario is the one the engine was built to reproduce: a single person born 1 July 1978, projection starting 2024, the spreadsheet's 2024 brackets (0, 16, 30, 37 and 45 percent at 0, 18,200, 45,000, 135,000 and 190,000), concessional cap 30,000, spending 80,000, inflation 4 percent, growth 8, 5 and 3.5 percent, super to last to age 80.

## Real rates (Fisher, FIRE-1)

(1 + nominal) / (1 + inflation) - 1: accumulation 1.08 / 1.04 - 1 = **0.0384615**; bridge 1.05 / 1.04 - 1 = **0.0096154**; retirement 1.035 / 1.04 - 1 = **-0.0048077**.

## Preservation

Born after 30 June 1964, so preservation age 60, reached in 1978 + 60 = **2038**.

## Year 2024 (HAND)

- Employer = min(30,000, 180,000 x 12 percent = 21,600) = **21,600.00**.
- Salary sacrifice = min(30,000 - 21,600 = 8,400, 180,000 x 15 percent = 27,000) = **8,400.00** (the cap binds).
- Super receives (21,600 + 8,400) x (1 - 15 percent contributions tax) = **25,500.00**.
- Taxable salary = 180,000 - 8,400 = **171,600.00** (no other income until 2033).
- Tax through the brackets: 16 percent x (45,000 - 18,200) = 4,288.00; 30 percent x (135,000 - 45,000) = 27,000.00; 37 percent x (171,600 - 135,000) = 13,542.00; total **44,830.00**. Medicare levy 2 percent x 171,600 = **3,432.00**. Income tax **48,262.00**.

## The retirement result

- **Super at preservation if retiring at the start of 2034: 427,994** (SPREADSHEET, to the dollar).
- The spreadsheet retires in 2033; the engine's sums first pass in 2034 and, run year by year (last section), FIRE is **2035**, aged 57, **11 years** from the start, with the bridge covered and super alone short, so extra super contributions would help. The one-year difference is deliberate: the spreadsheet still pays that year's super contributions after the test (spec section 6). This is the figure to settle first when the app is compared.
- Funds run out in **2061**, aged 83 (HAND, last section).

## Not yet derived

A couple scenario, a Medicare levy surcharge case, an unfunded case, each year's investment tax and super earnings, and the enter-a-value scenarios (raising spending, removing the Pension change, changing the retirement age). Each needs the projection rerun by hand to the FIRE year, which is lengthy and needs Beagle's own spreadsheet as the independent check; I have not written a figure I could not source.

## Open item for G8 and G9

`projectFire(inputs, 2024)` takes the start year, but the API and the page project from the current calendar year, so a check through them needs a scenario whose years are relative to the start, or a frozen clock. The pure-engine check in G8 is not affected.

# Slice 4b: FIRE planner, a couple with made-up figures

Status: DRAFT. Files: `ledger-fire-couple.json` (inputs), `expected-fire-couple.json`. Beagle asked (2026-12-19) for a second person and made-up figures for a better test; the figures are invented for that, not taken from anyone's records. Working: sheet `FIRE couple` in `golden-ledger-workings.xlsx`, as live formulas.

## The scenario

Alex (born 15 March 1980, salary 140,000, 12 percent employer super, 5 percent salary sacrifice, 120,000 outside super, 210,000 in super) and Sam (born 20 September 1983, salary 95,000, 12 percent employer super, 60,000 outside super, 150,000 in super). Spending 92,000. Inflation 3 percent; growth 7, 5 and 4 percent. Super must last to 90. Concessional cap 32,500 and the 2026-27 default brackets. Two dated changes: Sam's salary falls by 35,000 from 2033 (part-time), and Alex has 20,000 rental income from 2030. All growth is unrealised, so there is no investment tax. Projection starts 2026.

## Hand working (spec sections 3 and 4)

- Real rates: 1.07 / 1.03 - 1 = **3.8835 percent** (working); 1.05 / 1.03 - 1 = **1.9417 percent** (to preservation); 1.04 / 1.03 - 1 = **0.9709 percent** (after).
- Preservation year is the oldest person's: 1980 + 60 = **2040**. Super must last to 1980 + 90 = **2070**.
- Need: 92,000 until 2029. From 2030 Alex's rental 20,000 is taxed alone: 15 percent x (20,000 - 18,200) = 270.00 plus 2 percent levy 400.00 = 670.00, so the need is 92,000 - (20,000 - 670.00) = **72,670.00**.
- Working year 2026: Alex employer min(32,500, 16,800) = 16,800, sacrifice min(15,700, 7,000) = 7,000, taxable 133,000; Sam employer 11,400, taxable 95,000. Each year's after-tax income, less 92,000 spending, is the surplus invested outside super; each year's contributions less 15 percent tax go into super; each balance earns on its opening value plus half the year's flow.
- The test each year, on opening balances: bridge required = present value of each year's need from now to 2039 at the bridge rate; super required = present value of each year's need from 2040 to 2069 at the after-preservation rate; retire when outside-super covers the bridge and (outside-super less bridge) grown to 2040, plus super grown to 2040, covers super required.

## Result

- **FIRE in 2036**, Alex 56 and Sam 53, 10 years from the start. Opening balances: outside super **1,269,232.65**, super **879,826.48**. Bridge required **277,099.25**; super required **1,883,450.58**; super at preservation **950,178.78**. Super alone is short, so extra super would help.
- The margin in the FIRE year is **+138,194.13**; the year before it is **-88,343.46**, so 2036 is not a rounding accident.

## Compared with the engine

The workbook formulas and a separate Python implementation of the spec agree with each other, and the engine (`projectFire`, start year 2026) gives the same FIRE year, ages and every balance and requirement above to the cent.

## Not yet derived for the couple

Years after retirement and the run-out year, investment tax (needs a return mix that is not all unrealised), the Medicare levy surcharge, and enter-a-value scenarios (for example raising spending or removing the rental income). The engine's own run-out figures would not be independent, so those wait for a hand model of the retired years.

# Slice 5: ASX trades

Status: DRAFT. Files: `ledger-trades.json`, `expected-trades.json`. Working: sheet `Trades`. Rules: `docs/financial-semantics.md` section 6 (average cost, commission in the basis, a SPLIT multiplies, a reinvestment is income), `backend/src/securities/investment-replay.util.ts`. A made-up security, Example Mining Ltd (EXM), priced at 26.00 on 2026-07-15. The brokerage cash starts at 10,000.00.

1. 2026-02-10 BUY 100 at 40.00, commission 10.00: cost 100 x 40.00 + 10.00 = **4,010.00**, cash -4,010.00.
2. 2026-03-15 BUY 50 at 44.00, commission 10.00: cost 2,210.00; 150 shares, cost **6,220.00**, cash -2,210.00.
3. 2026-04-20 DIVIDEND, net 120.00 deposited, no charges: gross 120.00, cash +120.00. Shares and cost unchanged.
4. 2026-05-20 REINVEST 5 shares at 46.00, no commission: cost 230.00, a distribution paid in shares, so 230.00 of income and no cash. 155 shares, cost **6,450.00**.
5. 2026-06-10 SPLIT 2-for-1: shares x 2 = **310**; cost unchanged at 6,450.00; average cost 6,450.00 / 310 = 20.8065.
6. 2026-07-01 SELL 100 at 25.00, commission 10.00: proceeds 100 x 25.00 - 10.00 = **2,490.00**. Cost relieved at the running average: 100 x 6,450.00 / 310 = **2,080.6452**. Realised gain **409.3548**. Shares **210**, cost **4,369.3548**, cash +2,490.00.

**Results:** brokerage cash 10,000.00 - 4,010.00 - 2,210.00 + 120.00 + 2,490.00 = **6,390.00**. Market value 210 x 26.00 = **5,460.00**; unrealised gain 5,460.00 - 4,369.3548 = **1,090.6452**. Income (dividend gross plus the reinvestment) 120.00 + 230.00 = **350.00**.

**Scenario:** sell 10 more at 26.00 with commission 10.00 on 2026-07-10: proceeds 250.00; cost relieved 10 x 4,369.3548 / 210 = **208.0645** (a sale does not change the average); gain **41.9355**; 200 shares, cost **4,161.2903**, value **5,200.00**, cash **6,640.00**.

**Gap found: franking credits.** The app has no franking-credit field. The dividend is the cash received, a "Franking Credits" category exists but is a deductible-expense category, so a credit recorded there would reduce deductions instead of counting as income. The plan's "franked dividend" is therefore covered only as the cash dividend; modelling the credit is a separate proposal for you to decide.

# Slice 6: USD account and stored rates

Status: DRAFT. Files: `ledger-usd.json`, `expected-usd.json`. Working: sheet `USD`. Rules: `docs/financial-semantics.md` section 3 (rate direction, `applyFxConversion`), INV-FX-001 (`resolveFxRate`, `FX_MAX_RATE_AGE_DAYS` = 45), INV-FX-002.

- A rate is AUD per 1 USD. Stored: 1 June 1.5000, 30 June 1.5200, 15 July 1.5400. The rate for a date is the newest on or before it, no more than 45 days old; otherwise unknown, never 1.
- The USD account: 1,000.00 opening + 2,000.00 (10 June) - 350.00 (20 June) - 150.00 (5 July). On 25 June it holds **2,650.00 USD** and the rate is **1.5000** (the 30 June rate was struck after it), so **3,975.00 AUD**. On 15 July **2,500.00 USD** at **1.5400** = **3,850.00 AUD**. On 20 August the newest rate is 36 days old, so still **3,850.00 AUD**. On 1 September it is 48 days old: **unknown**, not 2,500.00 as AUD and not rate 1.
- A foreign entry: USD 100 spent on the AUD travel card with a 3 percent fee at the row's own rate 1.5300: base 100 x 1.53 = **153.00**; fee 3 percent of 153.00 = **4.59**, always making the charge larger; charged **157.59**.
- Net worth with a currency that has no rate: Cash 1,000.00 + USD in AUD 3,850.00 = known subtotal **4,850.00**; the NZ dollar account (500 NZD, no stored rate) makes the **total unknown**, with NZD named. It is not 5,350.00.

# Slice 7: a scheduled bill with an override

Status: DRAFT. Files: `ledger-bills.json`, `expected-bills.json`. Working: sheet `Bills`. Rules: `docs/financial-semantics.md` section 7 (month-end anchor, override addressed to a slot and moved, overdue carry of the last 31 days; INV-OCCURRENCE-003).

Rent 1,500.00 monthly from 2026-01-31, next due 2026-06-30 (unposted), today 2026-07-15. Slots keep the 31st as the anchor: 30 June, 31 July, 31 August, 30 September (clamped), 31 October. The 31 August slot has an override: 1,650.00 on 2 September.

- Due from today to 15 October: 31 July **1,500.00**, 2 September **1,650.00** (the 31 August slot, moved and repriced), 30 September **1,500.00**: total **4,650.00**.
- The 30 June occurrence is 15 days overdue (within 31), so it is carried onto today: **1 occurrence, 1,500.00**. A forecast starting today counts **6,150.00**.
- Not covered yet: a schedule left unposted for more than 31 days.

# Slice 8: Tax Summary FY2026 for everyone, Alex and Sam

Status: DRAFT. Files: `ledger-tax.json`, `expected-tax.json`. Working: sheet `Tax`. Rules: the Tax Summary behaviour in `website/docs/reports.md` and `backend/src/built-in-reports/tax-recurring-reports.service.ts`; per person, `docs/specs/household-members.md` section 3. The year starts in July and is named for the year it ends, so FY2026 is 2025-07-01 to 2026-06-30.

Left out of every figure: transfers, VOID rows, rows outside the year (30 June 2025, 1 July 2026), and a Tax excluded category (Gifts received, 500.00). A refund reduces its deductible category (Work expenses: 300.00 spent, 100.00 refunded). An investment distribution is its gross under its income category (Dividends 120.00 = 108.00 deposited + 12.00 foreign tax withheld) plus each categorised charge (Foreign tax withheld 12.00), owned by the holder of the investment account.

- **Everyone:** income Salary 10,000.00, Interest 90.00, Dividends 120.00 = **10,210.00**. Deductible: Work expenses 380.00, Donations 350.00 = **730.00**. Not deductible: Groceries 2,000.00, Foreign tax withheld 12.00 = **2,012.00**. Expenses **2,742.00**; net **7,468.00**.
- **Alex** (own accounts whole, joint half, the brokerage whole): Salary 6,000.00, Interest 50.00 + 20.00 = 70.00, Dividends 120.00 = **6,190.00**. Work expenses 330.00 (300 - 100 + 80 + 50), Donations 200.00 = **530.00** deductible; Groceries 1,200.00 + Foreign tax 12.00 = **1,212.00**. Expenses **1,742.00**; net **4,448.00**.
- **Sam** (own account whole, joint half): Salary 4,000.00, Interest 20.00 = **4,020.00**. Work expenses 50.00, Donations 150.00 = **200.00** deductible; Groceries 800.00. Expenses **1,000.00**; net **3,020.00**.
- Alex plus Sam equals Everyone for income (6,190.00 + 4,020.00 = 10,210.00) and for expenses (1,742.00 + 1,000.00 = 2,742.00).

Assumption: an investment distribution reaches the summary as its gross plus each categorised charge line (`docs/specs/investment-charges.md` section 9.3); to confirm on the first compare.

# Slice 9: franking credits and AMIT, entered once a year per holding (TARGET)

Status: DRAFT and a **target**. Files: `ledger-franking.json`, `expected-franking.json`. Working: sheet `Franking`. Beagle (2026-12-19) asked for franking credits in this model, and said franking credits and AMIT are entered only through a yearly end-of-financial-year (EOFY) tax-statement form per holding, never per dividend. The franking credits thread builds the form and owns its layout, so the field names here are working names. The app has no such field today, so a check against these figures fails until it is built.

## Rules used

- The franked amount, the unfranked amount and the franking credits are typed from the yearly statement, not computed per dividend.
- Distributions on the statement should equal the cash dividends received in the year; a difference is shown, not hidden.
- Grossed-up dividend income = distributions + franking credits. The credit is a tax offset: not cash, not a deduction.
- An AMIT cost base net amount adjusts the holding's cost base once a year: an excess (negative) lowers it, a shortfall (positive) raises it.
- Sanity check only: franked amount x 30 / 70 should be close to the stated credit.

## Holding EXM, FY2026

- Cash dividends during the year: 120.00 (20 April) + 70.00 (15 May) = **190.00**.
- Statement: franked 155.00, unfranked 35.00, franking credits 66.43. Distributions 155.00 + 35.00 = **190.00**, a difference from cash of **0.00**.
- Grossed-up dividend income 190.00 + 66.43 = **256.43**; tax offset **66.43**; brokerage cash **190.00** (net only).
- Sanity: 155.00 x 30 / 70 = 66.4286, which rounds to the stated **66.43**.
- **Scenario:** the registry corrects the statement to franking credits 60.00: grossed-up income **250.00**, tax offset **60.00**, cash unchanged at **190.00**.

## Holding EPT (a made-up AMIT trust)

Cost base 5,000.00 over 500 units (10.00 a unit). The statement gives an AMIT cost base net amount of **-30.00**, an excess, so the cost base becomes **4,970.00** and the average cost **9.94** a unit.

## Not derived

How the credit appears on the Tax Summary page (a separate offset line is assumed), per-person ownership of credits, an AMIT shortfall, the FIRE planner (its own franking assumption, `frankingCreditRate`, is untouched), and a statement that arrives in a later financial year than the dividends.

## Slice 6 review notes (found by checking the sheet against the app)

- The `netWorthWithMissingRate.knownSubtotalAud` of 4,850.00 is the USD account at 1.54 (3,850.00) plus the AUD cash (1,000.00). It leaves out the travel card's -157.59, which the same ledger holds; with it the known subtotal is 4,692.41. Net worth is also valued as of today, and a stored rate older than 45 days reads unknown, so on any date after 29 August 2026 the USD account itself is unknown. The line is not asserted until the sheet states its valuation date and includes the card.
- The loader works the card entry's account-currency amount out with `applyFxConversion` (-100.00 x 1.53 = -153.00, fee 3% = -4.59, amount -157.59), because the server stores the amount it is sent and does not derive it from the typed foreign amount.

## Slice 4 review notes (found by checking the sheet against the engine)

- The run-out year of 2056 at age 78 comes from the worked example in `docs/specs/fire-projection.md` section 6, which states the engine's own result when the spec was written. The engine now answers 2057 at 79 for the same inputs, after the per-person investment tax (#124) and the concessional and non-concessional split (#127). Either the spec example is stale or those changes moved the figure by a year; only a hand model of the retired years can say which. The golden check does not assert the run-out year until that model exists.
- The fixture's `medicareLevySurcharge` and `division293` fields hold notes ("off", "default, not reached") rather than structured values; the golden check treats them as the planner's defaults.
- The engine keeps four decimals; the sheet is worked in cents, so the check compares to the cent.

# Slice 4 and 4b rework after the FIRE rules changed (2026-12-22)

The planner now taxes super earnings (15% until pension phase), applies the new capital gains rules from 1 July 2027 and pays the Age Pension, all by default, and opens each person's super in their own preservation year. Both earlier slices were worked under the old rules.

- **Spreadsheet Option 1 (slice 4):** the spec states its worked example with super earnings untaxed, the 50% discount throughout and no Age Pension. The case now pins those three off (`SPREADSHEET_RULES` in the spec), so 427,994 stays the spreadsheet's own figure.
- **Couple (slice 4b):** worked under the same three switches. Under them my earlier model and a model rewritten from spec section 3 (own preservation years, highest running present value) give the same sheet: with Alex's super alone covering 2040 to 2043, the per-person rule does not change this household's figures.
- **Couple, second super opens at 67 (slice 4c, new):** Sam's preservation age is set to 67 (2050). Now `max(0, untilAllSuper - firstSuper)` is positive and the bridge requirement rises (2026: 1,273,727.27 against 957,086.21), so the per-person rule is exercised. FIRE stays 2036. The figures come from a model written before the engine was run; they agree to the cent.
- **Not covered for the couple:** the default super tax, capital gains and Age Pension rules (step 2, its own PR), the retired years and the funds-run-out year.

# Slice 4d: the couple with super earnings taxed at 15% (2026-12-23)

The same household as slice 4b, run with the planner's default 15% tax on super earnings (until pension phase), the capital gains rules and the Age Pension still off.

- **Rule used (spec sections 3 and 4):** a dollar of super is taxed `0.15 x nominal growth / (1 + inflation)` a year in today's dollars. In a working year the tax is that rate on the opening balance plus half the year's net flow, taken off the growth. In the test, super at preservation grows by `(1 + rB - xB)` a year to the first preservation year, then by `(1 + rR - xR) / (1 + rR)` a year to each person's own.
- **Result:** the sums still pass in 2036 (FIRE is 2037 once the years are run, last section), but super at preservation falls from 950,178.78 (slice 4b) to 846,756.15, and super at the FIRE-year start from 879,826.48 to 812,026.86, so a bug that ignored the tax would fail.
- **Independence:** the figures come from a model written from the spec before the engine was run, and agree to the cent in every year to 2036.
- **Not covered for the couple:** the capital gains rules and the Age Pension (separate scenarios), the retired years and the funds-run-out year.

# The FIRE year is also run year by year (2026-12-24)

A year is FIRE only if, run year by year from its opening balances, nothing goes short before the age super must last to (spec section 3, `lastsOk`). An independent model, written from the spec before the engine was read, gives the figures below. It was then reconciled with the engine on two conventions that move cents, not FIRE years (no Medicare levy where no bracket tax is payable; tax beyond savings leaves super before that year's growth).

- **Slice 4:** retiring in 2034 is 21,980.92 short in 2057 (age 79; 20,532.51 with minimum withdrawals, which the golden run leaves on). FIRE moves to **2035**, age 57, 11 years. It closes 2057 with 130,288.78 in super (133,421.67 with minimums) and runs out in 2061, age 83.
- **Slice 4d:** retiring in 2036 is 15,429.54 short in 2069 (15,450.53 with minimums). FIRE moves to **2037**, ages 57 and 54.
- **Slices 4b and 4c** stay at 2036.

# Slice 4e: FIRE planner, the couple under the default rules (HAND, two sums only)

Status: DRAFT, not yet reviewed by Beagle. Source: `expected-fire-couple-pension.json`. The inputs are the slice 4b couple with no rule pinned, so the 15 percent super earnings tax, the capital gains rules and the Age Pension all apply.

- **What changes from slice 4b.** Only `superRequired` and `bridgeRequired`, through the Age Pension in `lasts(a, E)`. Nobody reaches the qualifying age (67) before 2047 (Alex, born 1980) and 2050 (Sam, born 1983), so before then the pension is nil and the bridge figures are slice 4b's unchanged. The capital gains rules do nothing here because every return is unrealised.
- **The pension inside the sum.** For a year `y` from 2047 the household holds `B` as the year opens. Each person aged 67 or over gets half the couple's rate (two people are tested as a couple). Homeowner, couple limits: assets free area 499,000, taper 7.8 cents a dollar over, income free area 10,296, taper 50 cents. Assets are `B` alone (nothing is held outside super in this sum; `otherAssets` is 0). Income is Alex's rental 20,000 plus `B` deemed at 1.75 percent to 110,600 and 3.75 percent above. The rate is the lower of the two tests, never below 0. `R(y)` is the smallest `B` with `B * (1 + rR) + pension(y, B) >= need(y) + R(y + 1)`, found by bisection from 2069 back to 2040.
- **Result.** `superRequired` falls from 1,883,450.58 (no pension) to **1,207,382.85**, the same for every year the test is run because it depends on the window 2040 to 2069 and not on `t`.
- **The two sums.** With that, 2033 passes: bridgeRequired 471,374.51 against 932,145.69 outside super, superAtPreservation 724,499.15, so `bridgeOk` and `combinedOk` are true and `superOk` is false (`additionalSuperHelps`). 2032 fails `combinedOk`.
- **Not established.** The FIRE year. The engine reports 2034 because it also runs `lastsOk` (tax on investments outside super, minimum withdrawals and the pension, year by year), and 2033 fails that. This sheet derives only that 2033 is the earliest year the sums allow, and the check holds the engine's year to be no earlier than that. There is no independent figure for `lastsOk`, the retired years or the funds-run-out year; that is the remaining part of task G8.
- **Settled against the spec and the engine.** In the required sum the household holds `B` as the year opens and the pension tests count `B` as its financial assets (section 3, "a household holding B"; the engine passes `B` as the assets outside super, with no salary in retirement). Nothing else outside super is held, and the super of someone not yet in pension phase is left out, which makes no difference here because nobody is pension age until after both are in pension phase.

# Slice 2b: interest-only and fixed-rate periods

Status: DRAFT. Files: `expected-loan-periods.json`, spec `docs/specs/loan-period-reversion.md`, check `golden-ledger-loan-periods.integration.spec.ts`. Worked in Python Decimal from the spec, before the app was run.

## Interest-only for 5 years, 300,000 at 6%, monthly, 360-month term, first payment 2026-08-01

- Interest in the period is day-count: 300,000 x 6% x days / 365, to the cent. Days are counted from the previous due date.
- Payment 1 (2026-08-01, 31 days): 1,528.77. Payment 2 (31 days): 1,528.77. Payment 3 (2026-10-01, 30 days): 1,479.45 (1,479.452). Payment 8 (2027-03-01, 28 days): 1,380.82. Payment 60 (2031-07-01, 30 days): 1,479.45. Principal is 0.00 in all of them.
- After the period (payment 61, 2031-08-01, 300 payments left): the annuity on 300,000 over 300 months at 0.5% is 1,932.90. Its interest share is 1,500.00, so principal is 432.90. With the period's day-count interest of 1,528.77 (31 days) the repayment is 432.90 + 1,528.77 = 1,961.67, the spec's figure.

## Fixed for 3 years, 300,000 at 5.5%, monthly, 360-month amortisation, first payment 2026-08-01

- Payment: 300,000 x 0.0045833 / (1 - 1.0045833^-360) = 1,703.37 to the cent.
- 36 payments, the last on 2029-07-01; the term ends 2029-08-01 and the schedule ends the day before. Payment 37 would fall on 2029-08-01, which is not inside the period.
- Balance after payment 36, each month's interest rounded to the cent as a statement does: 287,179.33, the spec's figure.

## Differences found (reported, not adjusted)

- The app holds the payment at three decimals (1,703.367); the posting rounds it to the cent. The check compares at the cent.
- The app's preview helper (`calculateMortgagePaymentSplit`) rounds each month's interest to four decimals, so its balance after 36 payments is 287,179.34, one cent above the statement figure. The sheet says so (`previewToleranceCents`: 1). Whether the posting path gives .33 is not checked here: it needs the database-backed loan slice.

## Not derived

The schedule end date (the day before the term end), a rate change after the period, extra repayments, and several loans on one property.
