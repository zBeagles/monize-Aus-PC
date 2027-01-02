# FIRE Planner

The FIRE planner estimates **when you could stop working and still pay your way** (financial independence, retire early), using Australian superannuation rules. It works out, year by year, whether your investments outside super can carry you until you can reach your super, and whether your super can then last as long as you need it to.

Every figure is in **today's dollars**: you enter growth rates before inflation, and the planner takes inflation off for you. Every assumption is yours to set, nothing is looked up online, and the result is an estimate, not financial advice.

---

## Where It Lives

**FIRE Planner** is in the **Tools** menu. It is available to the account owner only.

![The FIRE planner with a saved scenario and its results](images/fire-planner-page.png)

## What FIRE and SWR Mean

**FIRE** stands for **financial independence, retire early**. You are financially independent when your investments can pay for your life without a wage, whether or not you choose to keep working.

**SWR** stands for **safe withdrawal rate**: the share of your savings you can spend in the first year of retirement, raising that dollar amount with inflation each year after, without expecting to run out.

The best known is the [4% rule](https://en.wikipedia.org/wiki/4%25_rule), from William Bengen's 1994 study of a 30-year retirement. Turned around, it says you need about 25 times your yearly spending:

| Withdrawal rate | Times yearly spending | Needed to spend $60,000 a year |
|---|---|---|
| 4% | 25 | $1,500,000 |
| 3.5% | about 28.6 | about $1,714,000 |
| 3% | about 33.3 | $2,000,000 |

Treat 4% as a starting point, not a promise:

- It was tested on United States markets, before tax and fees.
- It assumes 30 years. For 40 to 50 years or more, one [guide for early retirees](https://choosefi.com/financial-independence/early-retirement-4-percent-rule) suggests 3.25% to 3.5%.
- A [2016 Morningstar study for Australian retirees](https://www.firstlinks.com.au/safe-withdrawal-rates-australian-retirees/) found about 2.5% was safe over Australian history, after a 1% yearly fee. Looking ahead, it put 2.8% at a 99% chance of lasting, and 3.9% at 80%.
- It leaves out the Age Pension, and the years before you can reach your super.

### Your Plan's Own Rate

You do not enter a withdrawal rate. The planner works it out from your plan: the most you could spend in the year you stop, as a share of everything you expect to hold then. If you expect to hold $1,500,000 and could spend $66,000 a year, the rate is 4.4%.

It is worked out in three ways:

- **At your expected returns.** This is in the results for your FIRE year. Markets rarely follow the average, so treat it as about an even chance of lasting, not a safe one.
- **By chance of lasting.** Under [Testing Your Plan](#testing-your-plan), a table shows the rate, and the spending a year, that lasted in 99%, 95%, 90%, 80% and 50% of 1,000 random runs. A higher chance means a lower rate.
- **What survived past markets.** The rate that would have lasted through every past run of Australian markets long enough for your plan. This is the closest to how the 4% rule was worked out. Australian shares did well over those years, so it can be higher than the others.

Your rate can be above 4%. The Age Pension, other income and any one-off amounts pay for part of the spending, and your plan may be shorter than 30 years. The home loan and changes over time are paid on top of it. It fits the year and savings it was worked out for, so it moves when your plan does.

The rate is an answer, not a setting: your FIRE year comes from every year of your own plan, not from the rate. The growth rates you enter are what your investments earn, not a withdrawal rate.

## How the Prediction Works

At the start of each year, the planner asks two questions:

1. **Can you bridge to super?** Your investments outside super must cover every year of spending from now until super can be reached at **preservation age** (60 for anyone born after 30 June 1964). Each person's super waits for their own preservation age, so for a couple of different ages, outside investments and the first person's super must also cover the years until the second can reach theirs.
2. **Will it last after that?** What is left outside super, plus your super grown to preservation age, must cover your spending until the age you set under **Super must last until age**.

Those two answers are sums that leave some things out, such as tax on your investments, so the planner then runs your plan from that year, one year at a time, to the age super must last to. The first year where both answers are yes and no year goes short is your **FIRE year**. From that year salary and super contributions stop. Spending is paid from investments outside super first, and from super only once it can be reached; the planner never draws on super before preservation age.

Other income that continues after FIRE, such as a defined-benefit pension or net rent, is taken off what each year costs, after its tax. So is the [Age Pension](#age-pension) in the years it would be paid.

Each year is in one of three phases, shown in the workings: **Working** until the FIRE year, **Bridging to super** from FIRE until the first person can reach their super, and **Super accessible** after that. From the first year that spending could not be funded, the phase shows **Unfunded** in red instead. Each phase grows your money at its own rate (see [Spending and Growth](#spending-and-growth)).

> [!NOTE]
> The projection does not include carry-forward or bring-forward of contributions caps, tax brackets that rise with inflation, the seniors and pensioners tax offset, or the risk of a run of bad years early in retirement.

## The Results

- **Time to FIRE**, the **FIRE year** and the **oldest person's age at FIRE**. When the assumptions never reach FIRE, these say **Not reached** rather than showing a number.
- **Preservation age** and the year the first person reaches it.
- **Age Pension**: the first year any would be paid.
- **Outside super at preservation**: the investments outside super at the start of that year, which top up super if super alone falls short.
- **Money runs out**: the first year after FIRE that spending could not be paid from any balance, or the last projected year if the money lasts.
- **Your plan's withdrawal rate (SWR), at expected returns**: the most you could spend in your FIRE year, as a share of what you expect to hold then. See [Your Plan's Own Rate](#your-plans-own-rate).
- **Would more super help?** **Yes** means your outside investments cover the years until preservation age but super alone would not last, so contributing more to super would bring FIRE forward.

![The Projected balances chart, marking the FIRE year and the preservation year](images/fire-planner-projection.png)

**Projected balances** charts your outside-super investments and super each year, with the FIRE year, the preservation year and the year super must last to marked. **Show workings** opens the year-by-year table: the year, each person's age, the phase, salary, other income, income tax (on salary and other income alone, with the Medicare levy), investment growth outside super, investment tax (the extra tax the investment income adds on top of your own income, worked through your own tax brackets, less its franking credits, which are refunded if they are more than the tax), super growth after the tax on super earnings, spending, the net of your changes over time in the years any applies (extra salary or income adds, extra spending subtracts), both balances, what was needed to bridge to super, the super needed, and any shortfall. Select a year to open all of that year's workings directly beneath its row, and select it again to close them; several years can be open at once. **Refresh** beside the table works the projection out again, and the time beside it says when the figures on screen were last worked out. Every amount is in today's dollars; switch on **Show amounts before inflation is taken off** to see each year's amounts grown by your inflation rate instead. When large figures would not fit, the table's text gets smaller rather than the table scrolling sideways, and the table scrolls within the screen so its scroll bar is always in view. The workings come in sections, each ending in a subtotal: **Taxable income** (salary, other income, the changes over time to each, and the investment income paid out that year: the taxable part of the outside-super return, with franked dividends grossed up by their credits, the taxable part of gains held over a year, other realised gains and the taxable gain on what you withdraw), **Other and investments outside super** (salary sacrificed to super, any Age Pension, then the outside-super balance at the start of the year, what the year's savings added to it or spending drew from it, its growth, and the taxes paid from it, ending at the end-of-year balance), **Taxes** (income tax and the Medicare levy, investment tax, the Medicare levy surcharge and Division 293 tax), **Expenses** (living expenses, the changes over time to spending, and mortgage repayments) and **Super** (the start of the year, concessional contributions (the employer's super guarantee and salary sacrifice, before tax), the contributions tax taken from them on deposit, non-concessional contributions (paid from after-tax income, so not taxed on deposit; only their earnings are taxed), the minimum withdrawal for your age, any further withdrawals to pay the bills, growth before the super earnings tax, the earnings tax, and growth after it, ending at the end-of-year balance). The **FIRE test** follows, with each part of the test. With two people each section has a column for each person and a **Total** column; spending, the mortgage and the FIRE test are the household's and show only in the total.

## Your Assumptions

### People

Up to two people, each with a date of birth, their investments outside super (not the equity in your home), their super, a gross salary (before salary sacrifice, without employer super), other income, the employer super rate, salary sacrifice and after-tax super contributions as a percentage of salary. **Preservation age** starts at 60, the age for anyone born after 30 June 1964; clear the box to use the age set by law for the date of birth instead.

![The People assumptions for one person](images/fire-planner-assumptions.png)

For the starting balances, pick the Monize accounts that hold each person's investments in **Investment accounts outside super** and their super funds in **Super accounts**. The planner uses each account's current value, the same figure the Accounts page shows (an investment account at the market value of its holdings), converted into your reporting currency; the value appears under the picker. Anything you hold outside Monize goes in **Other investments not in Monize** and **Other super not in Monize**, which are added on top. Super funds and the cash account paired with each fund appear only under **Super accounts**, and **Investment accounts outside super** leaves them out. Pick both the fund and its paired cash account to count the fund's cash, because the fund is valued from its holdings and the cash account from its own balance. An account can be picked only once, in one box for one person; the accounts already picked in a box are listed first, so a saved choice is easy to untick. A fund or its cash account already picked under **Investment accounts outside super** from before this change stays there until you untick it and pick it under **Super accounts**. If an account cannot be valued, because a security has no price or there is no exchange rate for its currency, the planner says which account and what to add rather than guessing. With two people, **Share of excess savings per year invested by person 1** decides whose name each year's surplus is invested in (the rest goes to person 2), which affects the tax on their earnings.

### Spending and Growth

- **Yearly spending**, excluding the home loan. If you rent, include the rent.
- **Work it out from my spending** fills in yearly spending from your own transactions. It lists what you spent in each category over the last twelve whole months (fewer if your records are newer), all ticked. Untick anything you will not spend each year, then select **Use ... a year** to put the yearly average in the box. The figures match the Spending by Category report, so transfers are not counted. That includes loan repayments recorded as transfers. If you enter your home loan below, untick home loan interest so it is not counted twice.
- **Super must last until age**: the oldest person's age by which super, with what is left outside super, must still cover your spending (90 to start with).
- **Inflation** (3% to start with) and three growth rates (8%, 6% and 5% to start with): **Growth while working**, **Growth from FIRE to preservation age**, and **Growth once super can be reached**. A lower rate after FIRE reflects a more cautious portfolio. These are what your investments earn, not a [safe withdrawal rate](#what-fire-and-swr-mean).
- **Home loan**: two ways, which can be used together for different loans.
  - **Loans and mortgages in Monize**: pick each loan or mortgage account from the list. The planner reads what is owing, the rate now in force, the repayment and how often it is paid (extra repayments included), and the money in any [offset account](accounts.md), which lowers the interest. It shows what it read under the list. The repayment stays fixed until the loan is paid off; today's rate and offset balance are used for every year. A loan missing a rate or repayment is named so you can add it. Do not also type the same loan in. An offset account lowers the interest at today's balance for every year. If your plan should be able to spend that money, also pick the account under [People](#people): the part offsetting the loan earns no growth until the loan is paid off. This works only for a loan picked from Monize, and assumes the money stays in the offset account while the loan runs. Do not type it in as a figure instead, or it will be grown as an investment. Set up each loan's payment schedule first (edit the loan on the Accounts page and select **Set Up Recurring Payments**), so it has a rate, a repayment and how often it is paid. Closed loans, interest-only and linear mortgages, and loans already picked elsewhere in the plan are not offered.
  - **A loan not in Monize**: select **Add a home loan** and enter the amount owing, interest rate, years remaining and any extra yearly repayments.
  - Either way the repayment is fixed in dollars, so it shrinks in today's dollars each year, and is paid on top of your yearly spending.

### Changes Over Time

A change adds its amount to spending, salary or other income every year from its **first year** to its **last year**. Use a negative amount to lower a figure, and leave the last year blank for a change that continues. With two people, a salary or other income change names the **Person** it belongs to; a spending change is the household's. A salary change stops at FIRE, like the salary itself. For example: a big holiday in one year, a pension that starts at 55, or spending that falls by 10,000 a year from 70.

### Age Pension

The planner adds the Age Pension from age 67, after the assets test and the income test, and counts it when working out when you can stop. Investments outside super count, and so does the super of anyone who is 67 or drawing on it. Two people are tested as a couple, and each is paid half once they reach 67. The pension is shown untaxed.

**Super needed** in the workings is the smallest amount that lasts to the age you set, with the Age Pension someone holding that amount would be paid. It does not rise because you are on track to have more. For a couple, it can be lower while the younger partner's super is not yet counted by the Age Pension tests.

Tell it what else you own so the assets test is complete:

- **Main home**: pick the Monize account for the home you live in. The assets test leaves it out, along with up to 2 hectares of land it is on, and uses the lower limits for homeowners. If your home is not in Monize, switch on **We own our home** instead.
- **Other exempt assets**: anything else the test leaves out, such as a prepaid funeral or a refundable aged care deposit. [Services Australia](https://www.servicesaustralia.gov.au/individuals/services/centrelink/age-pension/who-can-get-it/assets-test/asset-types) lists what counts.
- **Other assets and money that count, and loans on them**: any bank, cash or investment account, cars, contents, an investment property and any loan secured on one, which comes off its value. Do not pick the loan on your main home. Money you want the plan to spend goes under [People](#people) instead. Money picked here is only counted by the two pension tests: it stays at today's value and, for the income test, is deemed to earn income. Super funds are picked under People.
- **Other assets not in Monize**: the total of anything else that counts.

Their current value is used for every year. An account can be picked in one place only. The page names accounts that are not picked anywhere, and says where each kind belongs. Accounts another Monize user shares with you cannot be picked: type their value instead. In a year's workings, **Assets counted by the Age Pension assets test** shows the total the pension was worked out from.

**Show rates and thresholds** opens every figure behind it: the full pension, the assets and income allowed, how fast the pension falls, the deeming rates, the Work Bonus and the qualifying age. They start at the 20 September 2026 figures and are yearly amounts. Change any of them, or **Reset to the starting figures**. Switch off **Include the Age Pension** to plan without it. If you had entered the pension as other income or a change over time, remove that so it is not counted twice.

### Tax and Super

The planner starts with the 2026-27 Australian resident tax rates, the 2% Medicare levy, the 12% Superannuation Guarantee and the 2026-27 concessional contributions cap. Keep them current when the law changes. You can also set the tax on concessional contributions and the company tax rate franked dividends carry.

**Tax on super earnings** has two rates. The first (15% to start with) applies until you have retired and reached your preservation age, or turned 65; the second (0% to start with) applies after that. Super above the **transfer balance cap** ($2.1 million each to start with) when you reach that point keeps paying the first rate. If your growth rates are already after this tax, set the first rate to 0.

**Minimum withdrawals from super**: once you have retired and reached your preservation age (or turned 65), a share of your super must be paid out each year: 4% under 65, 5% from 65, 6% from 75, 7% from 80, 9% from 85, 11% from 90 and 14% from 95. It pays your spending before any other investment is sold, and what is left is invested outside super, where its earnings are taxed. Super above the transfer balance cap has no minimum. **Show minimum withdrawal rates** opens the rates so you can change them or reset them.

**Capital gains outside super**: with **Use inflation indexation from 1 July 2027** on, gains built up before that date are taxed on half when sold, and gains after it are taxed in full on what they made above inflation, at no less than the minimum rate (30% to start with). The minimum does not apply in a year you are paid the Age Pension. Switch it off to tax half of every gain in every year. **Share of your investments that is unsold gain today** is where the planner starts from: if you paid 60,000 for investments now worth 100,000, enter 40%.

**Medicare levy surcharge**: switch on **No private hospital cover** when the household has none. Income here is salary, other income and the taxable part of the investment return (franked dividends with their credits, unfranked income, the taxable part of gains held over a year, other realised gains and the taxable gain on what you withdraw), plus salary sacrifice. The rate of the highest threshold it passes applies to the whole taxable income, and the surcharge is paid from savings. It starts at the 2026-27 single thresholds; for a couple, enter the family thresholds, which are tested on your combined income.

**Division 293 tax**: extra tax on concessional super contributions once income, the taxable investment return included, plus those contributions passes the threshold (250,000 to start with). It is charged on the contributions over it and paid from savings. Switch it off to leave it out.

**How your outside-super return arrives** splits each year's return into franked dividends, unfranked income and interest, gains held over a year (taxed on half until 1 July 2027), other gains, and unrealised growth (not taxed until sold). The parts must add up to 100% before a projection is shown.

## Advanced Analysis

The **Advanced analysis** tab adds life stages to the scenario, then tests the plan. It uses the assumptions on the **Planner** tab with the same tax, super and Age Pension rules.

### Life Stages

**Life stages** are part of the scenario, so the projection on the **Planner** tab counts them too. Save the scenario to keep them.

- **Part-time work after full-time work stops**: how many years, and each person's pay a year before tax. The **FIRE year** then means the year you stop full-time work. The employer pays super on this pay; salary sacrifice and after-tax contributions stop.
- **One-off amounts**: money you receive once, such as an inheritance or what is left after downsizing, in today's dollars after any tax. It is added to savings outside super in its year. For a one-off cost, add a spending change under [Changes Over Time](#changes-over-time).

### Testing Your Plan

Leave **Year you stop full-time work** blank to test your FIRE year, or enter another year, then select **Run analysis**. If you change anything afterwards, the page says the results are out of date until you run it again.

![The What would it take results for the year being tested](images/fire-planner-analysis.png)

**What would it take?** answers these for the year being tested:

- **Extra savings needed a year** until then, **or extra invested today**.
- **Maximum spending a year to last until age** (the age your super must last to), before changes over time and the home loan.
- **Withdrawal rate (SWR) at that maximum spending**, the **rate of your planned spending** (your yearly spending as a share of what you expect to hold when you stop), and the **maximum rate that survived past markets**, explained in [Your Plan's Own Rate](#your-plans-own-rate).
- **FIRE number**: the total you need when you stop, inside and outside super in the proportions the plan expects. **Progress** is what you hold today as a share of it.
- **Coast FIRE**: the first year you could stop saving and spend all your pay, and still stop work in the year being tested. Enter a later year to see how much sooner you could coast.

At your expected returns, stopping in your FIRE year always lasts here, because the planner runs the same years to choose that year.

Three stress tests then show whether the money lasts until the age you set under **Super must last until age**:

- **If markets crash**: everything invested falls by the amount you set in the year you stop, or 5 or 10 years later. Other years earn your expected returns. The same table has an **Inflation shock**: 2022 to 2024 repeated from the year you stop, when world shares (US dollar figures) fell 24% after US inflation and were back in the third year. **Part held in shares** sets how much follows it; the rest only keeps up with inflation for those years.
- **If past Australian markets repeat**: replays every run of years since 1950 that is long enough for your plan, using the All Ordinaries with dividends, before fees and after inflation. **Part held in shares** sets how much follows the market; the rest only keeps up with inflation.
- **If returns are random**: 1,000 runs in which each year's return varies around your growth rate by **Yearly ups and downs**. Asking again with the same figures gives the same answer. **Safe withdrawal rate by chance of lasting** lists the most you could spend a year for a 99%, 95%, 90%, 80% and 50% chance, from the same runs, with your own planned spending sorted in among them by its chance. A second table does the same for lasting only until you can first reach super, ignoring later years. The chart shows the age of the oldest person under each year.

> [!NOTE]
> The tests start from the year you stop work; years before that earn your expected rate. They are estimates, not forecasts or financial advice.

## Saving Scenarios

Name the assumptions and **Save** them to come back later, or **Save as new** to keep a variation, such as a lean and a comfortable budget side by side. Choose a saved scenario from **Scenario** to load it; the planner opens on the scenario you saved last, and the projection is always worked out afresh from the current year. **Delete** removes a scenario.

**Export to file** downloads the assumptions on screen (saved or not) as a `.json` file, handy for a backup or to move a scenario to another Monize. **Import from file** loads such a file as a new, unsaved scenario with its name filled in; press **Save** to keep it. The file also carries the names of the accounts you picked: on import each is matched to the account here with the same identity or, failing that, the same name, and any that cannot be found are listed so you can pick them again.

With two or more saved scenarios, **Compare scenarios** shows them side by side: each one's FIRE year, age at FIRE, years to FIRE, outside-super balance at preservation and when the money runs out, with each scenario's total balance on one chart.

## Your FIRE Year Over Time

Each time you open the planner, it records the current FIRE year of every saved scenario, one record for each month. **Your FIRE year over time** shows how the chosen scenario has moved since the first record, and **Show history** opens a chart and a table of every month. A month marked **Assumptions changed** moved at least partly because you changed the scenario, not only because your balances did. Pick your Monize accounts as starting balances to have the record follow your real balances. A month in which you did not open the planner has no record. If a scenario cannot be worked out, the planner says why and records nothing for it.
