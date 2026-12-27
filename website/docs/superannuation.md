# Superannuation

Australian superannuation funds are investment accounts with three extra rules: yearly caps on contributions, fees, insurance and tax taken out inside the fund, and a balance you cannot reach until you meet a condition of release. **Tools > Superannuation** tracks all three for every fund you hold. The year runs from 1 July to 30 June, as the caps do, whatever reporting year you use elsewhere. Superannuation is available to the account owner only: it is not in the Tools menu while you are acting for someone else through [Shared Access](shared-access.md).

### Mark Your Funds

Create an investment account for each fund the usual way (see [Accounts](accounts.md)). An account that holds a security of type **Super Fund** is a super fund automatically, with nothing to turn on. For any other investment account, turn it on in the **Other investment accounts** list at the bottom of **Super funds**. Its cash and holdings stay where they are: the page only adds the fund. Give it an **Access date**, the day you expect to meet a condition of release (usually reaching your preservation age, 60 for anyone born after 30 June 1964, and retiring). The fund then shows **Preserved until** that date, or **Accessible since** it once it has passed. Leave the date empty if you would rather not say; the fund then shows **Access date not set**.

![The Super funds card, with an investment account marked as a fund](images/superannuation-funds.png)

### Funds With Several Investments

A fund can hold more than one investment, such as two investment options and a direct share account. Create one investment account for each, turn each on under **Super funds**, give them the same **Fund name**, and choose how each is **Tracked by**:

- **Units and prices**: you record the holdings, and the [Investments](investments.md) page shows their performance.
- **Statement balance**: for options where your fund shows only an amount, as UniSuper and AustralianSuper pooled options do. The account must have no investment transactions; untick the linked cash and brokerage pair when you create it.

Press **Save details** after changing either. Moving money between two investments of a fund is a transfer between their accounts.

### Statement Balances

For an investment tracked by statement balance, record contributions and deductions as below, then enter the **Statement date** and **Statement balance** from your statement or app and press **Record balance**. Monize adds the difference as one investment earnings transaction (negative for a loss) in the category **Super Investment Returns**, which it creates if you do not have it. Entering the same balance again adds nothing. Do not split an earnings transaction: a split one is no longer counted as earnings. Before your first statement, set the account's **Opening balance** to what the investment held before your first recorded transaction; otherwise that money is counted as earnings. Enter statements oldest first: to add an older one, delete the later earnings transactions, then re-enter them.

**Balances and earnings** then shows each investment's opening balance, earnings, closing balance and an estimated return for the year after fees, grouped by fund. An investment tracked by units shows only its opening and closing values: cash plus holdings at the price on 30 June before the year and at the end of it (or today). If there is no price close to that date, the row says one from another day was used; add the 30 June price on the Securities page to make it exact. Opening and closing fund totals appear when every investment has a value in one currency. Fund earnings appear only when every investment states a balance.

The [Investments](investments.md#portfolio-performance) page, the **Investment Performance** report and the **Portfolio Value Over Time** report count this super too, from its first recorded transaction. The return is the earnings less the fund's fees. In the holdings list, such a fund shows the money put in, less any taken out, as its cost, and its earnings less fees as its gain. Contributions are not a gain, and contributions tax and insurance are not a loss. Because earnings arrive with each statement, the line steps on statement dates, and a note shows the date of each fund's last recorded balance. If you select only this super and no statement falls in the period, the return is shown as not available until you record one. **Portfolio Summary** and the allocation by security count it as a holding too; the country, sector, asset class and target allocations do not split it yet.

UniSuper's Defined Benefit Division works out your benefit by formula. You can enter the stated benefit as a balance, but its changes are not investment returns.

### Investment Options

Use this when one fund tracked by statement balance splits your money between options such as Balanced and Aggressive.

1. On the **Securities** page, create one security for each option with the type **Super Fund**.
2. On the **Superannuation** page, open **Investment options** under the fund and add each security. The first one you add takes everything recorded so far.
3. Under **Split of new money**, say what share of new money each option receives from a date. Until you save a split, new money goes to the first option.
4. Enter each option's statement balance. Monize records the difference as that option's earnings. Enter statements oldest first.
5. When you move money between options, record a **switch** with its date and amount. A gain or loss made before the switch is listed separately as **Earned before switching**, so the fund's total does not change.

The holdings list shows a row for each option, and the allocation chart shows a slice for each. Performance charts still show the fund as one row.

To change an older figure, delete the newer splits, switches and statement earnings first, then enter them again in order. If a transaction you edit leaves an option short, the page says which date no longer matches.

**A part your statement gives as an amount** inside a fund tracked by units, such as a military scheme's employer share: hold exactly one unit of a Super Fund security for it, add it under **Investment options**, and record its statement balance. The holdings list then shows its value without units or a price.

### More Than One Person

Contribution caps belong to each person, not to the household. If you keep super for more than one person, such as you and your partner, add each person under **Settings > Household** (see [Settings and Security](settings-and-security.md#household)). Then choose the **Owner** of each fund under **Super funds**, or in the fund account's own settings.

The page then shows a caps card for each person, counting only the contributions to the funds that person owns, so one person going over a cap is not hidden by the other's room. Funds with no owner are shown as **Not assigned** and are not counted towards anyone's caps until you choose an owner. If you have not added anyone, the page works as one combined set of caps, as before.

### Caps and Categories

Under **Caps and categories**, set the two yearly caps and the currency they are in. Before your first save the page offers the 2026-27 caps (32,500 concessional, 130,000 non-concessional) as a starting point; update them each 1 July when they change.

![The Caps and categories form, with both caps and a category for each kind](images/superannuation-caps.png)

Then choose the category you give each kind of transaction in your funds:

| Kind | Counts towards |
|------|----------------|
| **Employer (SG)** | Concessional cap |
| **Salary sacrifice** | Concessional cap |
| **Personal (deductible)**: personal contributions you claim as a tax deduction | Concessional cap |
| **Non-concessional**: after-tax personal or spouse contributions | Non-concessional cap |
| **Fees**, **Insurance**, **Tax** | Shown as what the fund deducted; never a contribution |

A transaction in either the cash or the holdings half of a fund that carries one of these categories is counted, and so is a category line of a split. Each kind needs its own category. A kind with no category is **Not tracked**, and the page says so above the caps.

### Recording Contributions and Deductions

Open the fund's cash account (on the [Investments](investments.md) or [Transactions](transactions.md) page, with only that account selected) and choose **New Transaction** (then **Cash Transaction** on the Investments page). For a super fund, Monize shows a super form with a **Type** instead of the usual fields:

| Type | What to enter |
|------|---------------|
| **Employer contribution (SG)**, **Salary sacrifice**, **Personal contribution (deductible)**, **After-tax contribution** | The amount the fund received |
| **Investment earnings** | The amount your fund credited, negative for a loss. Only for a fund tracked by statement balance; recording a statement balance does this for you |
| **Contributions tax**, **Insurance**, **Fees** | The amount taken out, without a minus sign. Enter a negative amount for a refund |
| **Other** | Anything else. Choose **Money in** or **Money out**, and a category if you want one |

Monize files each one under the category chosen for that type under **Caps and categories**, and creates and chooses one if there is none. If you have already given these transactions categories of your own, choose them there first so both old and new ones are counted.

To record a personal contribution you pay from your bank, press **Use the full form** and enter a transfer from that account into the fund, with the **Personal (deductible)** or **Non-concessional** category so it counts towards the right cap. The full form also has payees, tags, splits and attachments. Transfers, splits and reconciled transactions always open in it.

Contributions are counted in the year of the transaction's date, so date each one when the fund received it.

> [!NOTE]
> What happens inside a marked fund is not your income or spending: its contributions, earnings, fees and tax are left out of the built-in income and spending reports and the [Tax Summary](reports.md#tax-reports). They still count in your balances, net worth, caps and the FIRE Planner. The Tax Summary does not count a personal deductible contribution as a deduction: allow for it yourself when you do your return. Budgets leave them out too, though a transfer from your bank account into a fund can still count on a budget's transfer line. A custom report leaves them out unless you choose the fund's account in its filters. A category's own page still shows everything filed under it, and so does the Gains, Dividends & Interest report. The [Capital Gains](taxes.md#capital-gains) page leaves a fund's sales out.

### Reading the Page

The caps card shows the year's contributions across all your funds (or, with more than one person, across each person's own funds) against each cap, with the room left or how far over you are. Use the arrows beside the year to look at an earlier or later year. Below it, a row per fund lists each kind's total for the year.

![The Superannuation page for one fund, with the contribution caps for the year](images/superannuation-page.png)

A transfer into a fund from one of your other accounts with no category is not counted towards either cap, because Monize cannot tell whether it was a contribution, and of which kind. The page lists those transfers under the table so you can give each one a contribution category. A transfer between two of your super funds (a rollover) is not a contribution and is not listed, even when the two funds belong to different people; record a contribution split to a partner with a contribution category instead.

If one of your funds is in a different currency from the caps and holds contributions, the total and the room left are not shown, because the two cannot be added without a rate; the page shows what it could count instead.

### Unused Concessional Cap

If you put in less than the concessional cap in a year, you can use the rest in the next five years, as long as your total super balance was under 500,000 on 30 June before the year you use it. The oldest amounts are used first. Below the caps card, **Unused concessional cap** shows how much you can put in this year and what each of the five earlier years left unused, for each person.

1. Enter your **total super balance** on that 30 June. The page shows what your funds recorded; include any super held elsewhere.
2. A year is worked out from your records only when they cover all of it and show at least one concessional contribution. For any other year, and for the year still running, enter the total concessional contributions that ATO online services shows under **Super > Information > Carry forward concessional contributions**. A figure you enter replaces your records, and Monize works out what was left unused and what later years used up.
3. Press **Save unused cap**.

While a year is not known, the page does not show a total. It shows what the known years add up to. A year before the current one uses the cap that applied then; the current year uses the cap you set under **Caps and categories**.

### Super Funds Elsewhere in Monize

- On the [Investments](investments.md#overview) page, the **All**, **Other investments** and **Superannuation** switch above the account list shows every investment account, only those not marked as super funds, or only your super funds.
- The [FIRE Planner](fire-planner.md#people) can use a fund's current value as a person's starting super balance: pick it under **Super accounts**.

> [!NOTE]
> The caps card compares each year with the current caps you entered for the current and later years, and with the legislated concessional cap for earlier years. The non-concessional cap is the one you entered, for every year. The non-concessional bring-forward rule is not worked out for you.
