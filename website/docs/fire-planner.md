# FIRE Planner

The FIRE planner estimates **when you could stop working and still pay your way** (financial independence, retire early), using Australian superannuation rules. It works out, year by year, whether your investments outside super can carry you until you can reach your super, and whether your super can then last as long as you need it to.

Every figure is in **today's dollars**: you enter growth rates before inflation, and the planner takes inflation off for you. Every assumption is yours to set, nothing is looked up online, and the result is an estimate, not financial advice.

---

## Where It Lives

**FIRE Planner** is in the **Tools** menu. It is available to the account owner only.

## How the Prediction Works

At the start of each year, the planner asks two questions:

1. **Can you bridge to super?** Your investments outside super must cover every year of spending from now until the oldest person reaches **preservation age** (the age super can be accessed, 60 for anyone born after 30 June 1964).
2. **Will it last after that?** What is left outside super, plus your super grown to preservation age, must cover your spending until the age you set under **Super must last until age**.

The first year both answers are yes is your **FIRE year**. From that year salary and super contributions stop. Spending is paid from investments outside super first, and from super only once it can be reached; the planner never draws on super before preservation age.

Other income that continues after FIRE, such as a defined-benefit pension or net rent, is taken off what each year costs, after its tax.

Each year is in one of three phases, shown in the workings: **Working** until the FIRE year, **Bridging to super** from FIRE until the oldest person reaches preservation age, and **Super accessible** after that. From the first year that spending could not be funded, the phase shows **Unfunded** in red instead. Each phase grows your money at its own rate (see [Spending and Growth](#spending-and-growth)).

> [!NOTE]
> The planner does not include the Age Pension, the transfer balance cap, carry-forward or bring-forward of contributions caps, tax brackets that rise with inflation, or the risk of a run of bad years early in retirement. Super counts as reachable for both people from the year the **oldest** person reaches preservation age, which is optimistic for a couple with a large age gap.

## The Results

- **Time to FIRE**, the **FIRE year** and the **oldest person's age at FIRE**. When the assumptions never reach FIRE, these say **Not reached** rather than showing a number.
- **Preservation age** and the year it is reached.
- **Outside super at preservation**: the investments outside super at the start of that year, which top up super if super alone falls short.
- **Money runs out**: the first year after FIRE that spending could not be paid from any balance, or the last projected year if the money lasts.
- **Would more super help?** **Yes** means your outside investments cover the years until preservation age but super alone would not last, so contributing more to super would bring FIRE forward.

**Projected balances** charts your outside-super investments and super each year, with the FIRE year, the preservation year and the year super must last to marked. **Show workings** opens the year-by-year table: the year, each person's age, the phase, salary, other income, income tax (on salary and other income alone, with the Medicare levy), investment growth outside super, investment tax (the extra tax the investment income adds on top of your own income, worked through your own tax brackets, less its franking credits, which are refunded if they are more than the tax), super growth after the tax on super earnings, spending, the net of your changes over time in the years any applies (extra salary or income adds, extra spending subtracts), both balances, what was needed to bridge to super, the super needed, and any shortfall. Select a year to open all of that year's workings directly beneath its row, and select it again to close them; several years can be open at once. **Refresh** beside the table works the projection out again, and the time beside it says when the figures on screen were last worked out. Every amount is in today's dollars; switch on **Show amounts before inflation is taken off** to see each year's amounts grown by your inflation rate instead. When large figures would not fit, the table's text gets smaller rather than the table scrolling sideways, and the table scrolls within the screen so its scroll bar is always in view. The workings come in sections, each ending in a subtotal: **Taxable income** (salary, other income, the changes over time to each, and the investment income paid out that year: the taxable part of the outside-super return, with franked dividends grossed up by their credits, half of gains held over a year, other realised gains and half the gain on what you withdraw), **Other and investments outside super** (salary sacrificed to super, then the outside-super balance at the start of the year, what the year's savings added to it or spending drew from it, its growth, and the taxes paid from it, ending at the end-of-year balance), **Taxes** (income tax and the Medicare levy, investment tax, the Medicare levy surcharge and Division 293 tax), **Expenses** (living expenses, the changes over time to spending, and mortgage repayments) and **Super** (the start of the year, concessional contributions (the employer's super guarantee and salary sacrifice, before tax), the contributions tax taken from them on deposit, non-concessional contributions (paid from after-tax income, so not taxed on deposit; only their earnings are taxed), withdrawals, growth before the super earnings tax, the earnings tax, and growth after it, ending at the end-of-year balance). The **FIRE test** follows, with each part of the test. With two people each section has a column for each person and a **Total** column; spending, the mortgage and the FIRE test are the household's and show only in the total.

## Your Assumptions

### People

Up to two people, each with a date of birth, their investments outside super (not the equity in your home), their super, a gross salary (before salary sacrifice, without employer super), other income, the employer super rate, salary sacrifice and after-tax super contributions as a percentage of salary. **Preservation age** starts at 60, the age for anyone born after 30 June 1964; clear the box to use the age set by law for the date of birth instead.

For the starting balances, pick the Monize accounts that hold each person's investments in **Investment accounts outside super** and their super funds in **Super accounts**. The planner uses each account's current value, the same figure the Accounts page shows (an investment account at the market value of its holdings), converted into your reporting currency; the value appears under the picker. Anything you hold outside Monize goes in **Other investments not in Monize** and **Other super not in Monize**, which are added on top. An account can be picked only once, in one box for one person; the accounts already picked in a box are listed first, so a saved choice is easy to untick. If an account cannot be valued, because a security has no price or there is no exchange rate for its currency, the planner says which account and what to add rather than guessing. With two people, **Share of excess savings per year invested by person 1** decides whose name each year's surplus is invested in (the rest goes to person 2), which affects the tax on their earnings.

### Spending and Growth

- **Yearly spending**, excluding the home loan. If you rent, include the rent.
- **Super must last until age**: the oldest person's age by which super, with what is left outside super, must still cover your spending (90 to start with).
- **Inflation** (3% to start with) and three growth rates (8%, 6% and 5% to start with): **Growth while working**, **Growth from FIRE to preservation age (SWR)**, and **Growth once super can be reached (SWR)**. A lower rate after FIRE reflects a more cautious portfolio.
- **Home loan**: the amount owing, interest rate, years remaining and any extra yearly repayments. The repayment stays fixed in dollars, so it shrinks in today's dollars each year, and stops when the loan is paid off. These figures are typed in, not read from a mortgage in Monize, so an [offset account](accounts.md#offset-accounts) does not lower the interest here. To allow for one, enter the amount owing less the offset balance, and then do not also pick the offset account as an investment outside super.

### Changes Over Time

A change adds its amount to spending, salary or other income every year from its **first year** to its **last year**. Use a negative amount to lower a figure, and leave the last year blank for a change that continues. With two people, a salary or other income change names the **Person** it belongs to; a spending change is the household's. A salary change stops at FIRE, like the salary itself. For example: a big holiday in one year, a pension that starts at 55, or spending that falls by 10,000 a year from 70.

### Tax and Super

The planner starts with the 2026-27 Australian resident tax rates, the 2% Medicare levy, the 12% Superannuation Guarantee and the 2026-27 concessional contributions cap. Keep them current when the law changes. You can also set the tax on concessional contributions and on super earnings, the company tax rate franked dividends carry, and what share of a withdrawal from your investments is a capital gain.

**Medicare levy surcharge**: switch on **No private hospital cover** when the household has none. Income here is salary, other income and the taxable part of the investment return (franked dividends with their credits, unfranked income, half of gains held over a year, other realised gains and the gains on what you withdraw), plus salary sacrifice. The rate of the highest threshold it passes applies to the whole taxable income, and the surcharge is paid from savings. It starts at the 2026-27 single thresholds; for a couple, enter the family thresholds, which are tested on your combined income.

**Division 293 tax**: extra tax on concessional super contributions once income, the taxable investment return included, plus those contributions passes the threshold (250,000 to start with). It is charged on the contributions over it and paid from savings. Switch it off to leave it out.

**How your outside-super return arrives** splits each year's return into franked dividends, unfranked income and interest, gains held over a year (taxed on half), other gains, and unrealised growth (not taxed until sold). The parts must add up to 100% before a projection is shown.

## Saving Scenarios

Name the assumptions and **Save** them to come back later, or **Save as new** to keep a variation, such as a lean and a comfortable budget side by side. Choose a saved scenario from **Scenario** to load it; the planner opens on the scenario you saved last, and the projection is always worked out afresh from the current year. **Delete** removes a scenario.

**Export to file** downloads the assumptions on screen (saved or not) as a `.json` file, handy for a backup or to move a scenario to another Monize. **Import from file** loads such a file as a new, unsaved scenario with its name filled in; press **Save** to keep it. The file also carries the names of the accounts you picked: on import each is matched to the account here with the same identity or, failing that, the same name, and any that cannot be found are listed so you can pick them again.

With two or more saved scenarios, **Compare scenarios** shows them side by side: each one's FIRE year, age at FIRE, years to FIRE, outside-super balance at preservation and when the money runs out, with each scenario's total balance on one chart.
