# Taxes

**Tools > Taxes** collects the tools for the deductions and taxes that shape your pay and your tax return. **Payroll Deductions** puts a yearly maximum on the deductions your paycheque takes, so that your scheduled paycheque stops collecting a deduction once the year's maximum is reached and starts again when the year resets, and your cash flow forecast shows the larger paycheques that follow. **Investment Tax Statements** records each holding's end-of-year tax statement (franking credits, capital gains, foreign income and the AMIT cost base adjustment), so the Tax Summary counts what the statement says rather than the cash you received.

---

## Tax in Monize Aus

Tax shows up in several places in Monize. Each one is set by you; Monize does not look up tax rates or rules online.

| What | Where |
|------|-------|
| **Your financial year** | **Financial year starts in** in [Settings](settings-and-security.md) (July by default). The year is named by the year it ends in, so FY2026 runs from 1 July 2025 to 30 June 2026. Reports and the dashboard offer **FYTD** (financial year to date) beside the calendar **YTD** |
| **Income, expenses and deductions for a year** | The **Tax Summary** report, under [Tax Reports](reports.md#tax-reports) |
| **Which spending you can claim** | Turn on **Tax deductible** on each such expense category (see [Tax Deductible Categories](categories-and-payees.md#tax-deductible-categories)) |
| **What has nothing to do with tax** | Turn on **Tax excluded** on a category, such as gifts or super contributions, to leave it out of the Tax Summary (see [Tax Excluded Categories](categories-and-payees.md#tax-excluded-categories)) |
| **Super contributions against the caps** | [Superannuation](superannuation.md), its own entry in the Tools menu. The super year is always 1 July to 30 June |
| **Tax in a retirement projection** | The income tax brackets, Medicare levy, Medicare levy surcharge, Division 293 tax and the tax on super, under **Tax and super** in the [FIRE Planner](fire-planner.md#tax-and-super) |
| **Deductions that stop at a yearly maximum** | **Payroll Deductions**, below |
| **Franking credits, AMIT and other figures from a year-end tax statement** | **Investment Tax Statements**, below |
| **Capital gains tax on shares and funds you sold** | **Capital Gains**, below |

---

## The Taxes Page

Open **Tools > Taxes**. Each tool is a card; click one to open it. Taxes is available to the account owner only: it is not in the Tools menu while you are acting for someone else through [Shared Access](shared-access.md).

![The Taxes page with its Payroll Deductions card](images/taxes-page.png)

| Tool | What it does |
|------|--------------|
| **Capital Gains** | The net capital gain on the shares and funds you sold in a financial year, with the 12-month discount and your capital losses |
| **Payroll Deductions** | Yearly maximums on the deduction lines of your payroll bill, what each deduction has collected this year and in earlier years, and a paycheque that stops collecting a deduction once its maximum is reached |
| **Investment Tax Statements** | The figures from each holding's end-of-financial-year tax statement, which the Tax Summary uses in place of the distributions you recorded for that holding |

---

## Payroll Deductions

Some payroll deductions stop for the year once you have paid their maximum: in Canada, for example, CPP contributions and EI premiums, and in the United States the Social Security tax. In Australia, PAYG withholding and the Medicare levy have no yearly maximum, but you can use a rule to stop a salary sacrifice line once it reaches the amount you planned for the year, for example to keep your concessional contributions under the cap (see [Superannuation](superannuation.md#caps-and-categories)). The examples below use Canadian deductions, but the rules work the same way for any deduction line. A scheduled paycheque in Monize would otherwise keep deducting the same amount all year, so the bills you post and the forecast you plan with would be wrong for the last months of every year. A payroll deduction rule fixes that for one deduction on one paycheque.

### Before You Start: a Split Paycheque

The rules work on a scheduled deposit that records your paycheque as a split (see [Split Scheduled Transactions](bills-and-deposits.md#split-scheduled-transactions)):

| Line | Category | Amount |
|------|----------|--------|
| Gross pay | Salary | 3,100.00 |
| Income tax | Payroll Deductions: Income Tax | -512.60 |
| Pension | Payroll Deductions: CPP Contributions | -176.43 |
| Employment insurance | Payroll Deductions: EI Premiums | -50.84 |
| Second pension tier, not deducted yet | Payroll Deductions: CPP2 Contributions | 0.00 |

The bill's amount is the net pay that reaches your account. Each deduction is a negative line with its own category; a line of zero is a deduction the paycheque does not take at the moment but will later (one that starts part-way through the year, or one already stopped for this year).

### The Payroll Deductions Page

Open **Tools > Taxes > Payroll Deductions**. With no rules yet, the page explains what to do and offers **Create Your First Rule**. Once you have rules, each one is a row:

![The Payroll Deductions page: three deduction rules on the Paycheque bill, each with its yearly maximum, the date it resets and what it deducts per paycheque](images/taxes-payroll-list.png)

| Column | Description |
|--------|-------------|
| **Bill** | The scheduled paycheque the rule caps |
| **Category** | The deduction line it caps |
| **Yearly maximum** | The most the category collects in one year, in the bill's currency |
| **Resets on** | When the count next starts again from zero |
| **Per paycheque** | What one paycheque deducts: **From the bill's line**, or **Entered** by you when the bill's line is zero. **Expected amount needed** means neither is known, so the forecast cannot project the deduction |
| **Actions** | Edit or delete the rule |

**Back to Taxes** returns to the Taxes page.

### Creating Deduction Rules

Click **+ New Rule**. One form creates the rules for several deductions of one paycheque at once.

![The New Deduction Rule dialog: the Paycheque bill, a yearly reset on 1 January, and two deduction categories with their yearly maximums estimated from earlier years, one deducting the bill's line and one, whose line is zero, with a suggested amount per paycheque](images/taxes-payroll-form.png)

| Field | Description |
|-------|-------------|
| **Payroll scheduled bill** | The scheduled deposit that is your paycheque. Only active bills that pay in more than they take out are offered |
| **Resets** | How often the count starts again: **Yearly** |
| **Reset date** | The day each year the count starts again. A new rule starts at the beginning of your next financial year (1 July unless you changed **Financial year starts in** in [Settings](settings-and-security.md)); choose another date for a deduction that resets at a different time |
| **Deduction category** | One of the bill's deduction lines. Only the bill's own deduction lines are offered, and not those that already have a rule |
| **Yearly maximum** | The most this category collects in one year, in the bill's currency |
| **Expected per paycheque** | Shown only when the bill's line for the category is zero: what a paycheque usually deducts once it does. When the bill has a line, the form shows it instead ("The bill's line deducts ... per paycheque") |

**+ Add another category** adds a row for the next deduction of the same bill, and the button beside a row removes it. All the rows are saved together or not at all.

Monize fills in what it can from your history, and says so under the box:

- **Yearly maximum**: estimated from what the category has already collected. A deduction that stopped this year stopped at its maximum, so the year's total is the estimate; otherwise it is last year's total, or this year's when that is already higher.
- **Expected per paycheque**: the amount your transactions in this category most often show over the last year.
- When another paycheque already has a rule on the same category, the new row starts from that rule's maximum, because the two share one maximum (see [Several Paycheques](#several-paycheques)).

A figure you type is never replaced. Check the suggestions against the official maximums for the year: they come from your own history, not from any government source.

To change a rule, click the edit button on its row: the **Edit Deduction Rule** dialog holds that one category. The delete button removes a rule after you confirm; transactions already posted are not changed, and the next paycheque posts its full line.

### What a Rule Does

When the paycheque is **posted**, automatically or from the Post dialog, each deduction line with a rule is reduced to the room left under the year's maximum, down to zero, and the paycheque's amount grows by the difference. For example, with EI capped at 1,077.48 and 1,024.00 paid so far this year:

| Paycheque | Line on the bill | Room left | Line as posted | Net pay |
|-----------|------------------|-----------|----------------|---------|
| 24 April | -64.00 | 53.48 | -53.48 | 10.52 more |
| 8 May | -64.00 | 0.00 | 0.00 | 64.00 more |
| First paycheque after the reset | -64.00 | 1,077.48 | -64.00 | as usual |

What has been paid is read from your transactions at the moment the paycheque posts: every transaction in the category since the last reset date, in any account, in the bill's currency. A refund in the category lowers it. Transactions in another currency are not counted, so in that case the paycheque errs towards deducting.

A rule never changes a transaction that is already posted: it only shapes the next paycheque. Lines that are not deductions (the gross pay) are left alone, and a rule never raises a deduction above the bill's line.

The same reduction shows wherever Monize looks ahead:

- The [Cash Flow Forecast](bills-and-deposits.md#cash-flow-forecast) on the Bills & Deposits page and the dashboard projects each future paycheque with the reduced deduction, the larger net pay that follows, and the full deduction again after the reset date.
- Editing one occurrence of the paycheque (see [Overriding Individual Occurrences](bills-and-deposits.md#overriding-individual-occurrences)) opens it with the lines as the posting will cap them.

### Year to Date and Previous Periods

Two buttons under the list open the figures behind the rules.

**Show year-to-date** opens **Paid this period**: for each category, the bills that cap it, the current **Period**, what it has **Paid** so far, the **Yearly maximum** and what is **Remaining**. Paid counts every transaction in the category, across every account, in the bill's currency; when some were in another currency, the row says how many were left out.

![Paid this period: what each deduction has collected since 1 January against its yearly maximum, with EI premiums already at their maximum and CPP contributions close to it](images/taxes-payroll-year-to-date.png)

**Show previous periods** opens **Previous Periods**: what each category collected in each of its last five completed years, newest first. It is a quick check of last year's maximum when you confirm this year's.

![Previous Periods: what each deduction collected in each of the last two years](images/taxes-payroll-previous-periods.png)

For a full year-by-year and paycheque-by-paycheque view, use the **Payroll Deductions** report under Reports; see [Tax Reports](reports.md#tax-reports).

### Several Paycheques

When two paycheques deduct to the same category (a mid-month and a month-end paycheque, or two jobs) and each has a rule on it, they share one maximum: the room is spent in date order across both bills, and where their maximums differ the lower one applies. The year-to-date table shows such a category once, naming both bills.

### Reminder Before the Reset

Two months before a rule resets, Monize sends a notification asking you to confirm next year's maximum, since most maximums change every year. Nothing changes if you do not act: the rule keeps its values and resets on its date. Open the notification to go to Payroll Deductions and edit the rule. Where the notification is delivered is set under [Notifications](settings-and-security.md#notifications).

### This Year and Next Year

A rule keeps its figures for each period separately, so you can enter next year's maximum before this year is over without changing this year's. When you edit a rule, the dialog shows **This period** and **Next period** separately, each with its own maximum and, where the bill has no line for the category, its own expected amount per paycheque. In the two months before the reset, the window the reminder opens, the next period's fields are already showing. At any other time, select **Set the figures for the next period** to show them.

- **This period** is the maximum the paycheque is capped against now, and the one the year-to-date table and the report measure this year's paid figure and percentage against.
- **Next period** takes over on the reset date. The forecast refills the room to this figure on that day, and a paycheque posted on or after it is capped against it. Leave it empty to keep this period's figures. Clearing a next maximum you entered earlier goes back to carrying this period's figures forward.

The rules list shows the next period's maximum under the current one when they differ. Once the reset date passes, the next period becomes this period. The report then shows last year's maximum, remaining room and percentage against last year, rather than **Not recorded**.

> [!TIP]
> Set the rules up early in the year, before any maximum is reached. Rules created later still work: the paid figure always comes from the transactions already in the category, so the next paycheque is capped correctly from the day you save.

---

## Tax Estimate

**Taxes**, then **Tax Estimate**, shows the tax one person is likely to owe, or get back, for a financial year. It is an estimate, not tax advice.

![The Tax Estimate page](images/taxes-estimate.png)

It starts from the same figures as the Tax Summary (recorded income, deductible expenses and investment tax statements), works out income tax, the low income tax offset, the Medicare levy and surcharge and any study loan repayment, then takes off the tax already paid and franking credits.

### The transactions behind your taxable income

Under the **Taxable income** section, press **Show transactions** to list every recorded transaction, investment distribution and charge counted as income or as a deduction, oldest first. Deductions, refunds and reversals show their effect on taxable income, so a deduction is negative. The amounts are as recorded, so they do not include the full-year projection. Investment tax statements, the amounts you type in and the standard work deduction have their own lines above and are not listed.

Click a column heading to sort by it, and click it again to reverse the order. **Search** matches the payee, description and category, and you can also narrow the list by category and by type (income or deduction). **Subtotal shown** adds up the rows currently listed, with deductions taken off. The sort is remembered; the filters are not.

Each line in these lists has a **View** link. It opens that transaction in the register, or the Investments page for an investment row with no cash transaction, or Investment Tax Statements for a statement line.

Under **Taxable income**, **Show statements** lists each investment tax statement counted, one line per holding, with a column for each figure that has an amount (such as 13Q Franking credits) and a total.

### Where tax already paid comes from

Click the **Already paid** heading to fold the section; folded, it still shows the total.

**Already paid** adds up four things:

- **Tax withheld**: the rows in the categories you choose under **Categories holding tax withheld from pay** (projected to a full year like your income), plus what you type in **Other tax withheld**.
- **TFN amounts withheld**: from your investment tax statements.
- **PAYG instalments**: what you type in.
- **Franking credits**: from your investment tax statements. For years before they were refundable, only as much as your tax.

Under that section, press **Show transactions** to list the withholding rows and each statement's TFN amount and franking credit, with the same sorting, filters and subtotal. Typed amounts are not listed, and the list is not projected, so its subtotal can differ from the total above.

### Years and tax brackets

You can pick any financial year back to your first recorded transaction, no earlier than FY2000 (1999-00). The **Tax brackets** section shows that year's resident brackets and Medicare levy rate. Change them, or the levy threshold, and press **Save brackets** to use your own for that year, or **Use the standard brackets** to go back.

For earlier years the estimate also applies that year's low income offsets, Medicare levy surcharge and temporary levies (the flood levy and budget repair levy). Study loan repayments are only worked out from FY2026.

The same section has the **Medicare levy low-income threshold**: no levy is charged on taxable income up to it. The 2026-27 figure starts as the 2025-26 one, so enter the new amount when it is announced, then press **Save brackets**.

A note under the **Tax** section shows the taxable income the Medicare levy is assessed on, and the threshold used.

### Tax withheld from your pay

Record each pay as a split transaction: the gross salary as income, and the tax withheld as an expense in a category such as "PAYG Withholding". Choose that category under **Categories holding tax withheld from pay**. If you only record take-home pay, enter the tax in **Other tax withheld** and add the same amount to **Other income**.

### The current year

By default the year in progress is projected to a full year from the days that have passed. A one-off receipt such as a bonus or dividend is scaled up too, so the figure moves around early in the year. Amounts you type and tax statements are already full-year and are not scaled.

### Division 293 tax

Division 293 is an extra 15% on concessional super contributions when your income plus those contributions is over 250,000. It is charged on the part over 250,000 or on the contributions, whichever is smaller. The ATO bills it separately and you can pay it from super, so the page shows it on its own and leaves it out of the total tax and the bill or refund.

The contributions are the ones recorded in your super funds, up to your cap. Type them in **Concessional super contributions** if some are not recorded in Monize, or if your fund is a defined benefit fund that reports a different figure. Contributions over your cap are not counted, so if you are over it and Monize does not know your unused cap, it asks instead of guessing.

### What is not included

The seniors offset, the family Medicare levy reduction, other offsets and part-year residency. Capital gains from share sales are only included if you type the net capital gain, which the [Capital Gains](#capital-gains) page works out for you. Your financial year must start in July with AUD as your default currency. When the household has more than one person, each is estimated separately.

---

## Capital Gains

**Taxes**, then **Capital Gains**, works out one person's net capital gain for a financial year from the sales in your investment accounts. It is a guide, not tax advice. Your default currency must be AUD and your financial year must start in July.

Choose the **Financial year**, and the **Person** when your household has more than one. A joint account's sales are shared equally between its owners. Super funds are left out, because the fund pays their tax.

### How a sale is worked out

Each purchase is kept as its own parcel, with its own date and cost including brokerage. A sale uses up parcels, and each line under the sale shows the date bought, units, proceeds, cost base and gain. Amounts in another currency are converted into AUD at the rate for each trade.

The box beside each sale sets which units it used:

| Choice | Units sold |
|--------|------------|
| **Oldest units first** | The earliest purchases first. This is the starting choice |
| **Smallest taxable gain first** | The units that add the least to your taxable gain, after the discount |

The ATO lets you choose which units you sold when you can identify them. Keep a record of your choice, and use the same one in your tax return. Changing it here also changes the parcels left for later sales.

Units held for more than 12 months, not counting the day you bought them or the day you sold them, are marked **50%** for the capital gains discount.

### Sales from 1 July 2027

New rules apply to gains that accrue from 1 July 2027. A sale after that day of units you held before it shows two lines:

- **Up to 30 June 2027**: the value on 30 June 2027 less what you paid. The 50% discount still applies to it if you held the units for 12 months.
- **From 1 July 2027**: the sale price less the value on 30 June 2027. If you held the units for 12 months, that value is indexed for inflation, so only the gain above inflation is taxed. Indexation never turns a gain into a loss.

Units bought from 1 July 2027 get indexation and no discount.

If a holding has split since 30 June 2027, check that its stored price for that day is the one quoted at the time, before the split.

Monize needs two things for this:

1. A price for each holding on 30 June 2027, or in the week before it. Add it on the [Securities](investments.md) page if it is missing.
2. The CPI index number for the quarter you sold in and the quarter the cost was paid. The page lists the ones it needs under **CPI index numbers**. Get them from the Australian Bureau of Statistics Consumer Price Index release (All Groups CPI), and click **Save** beside each.

The ATO also taxes gains from 1 July 2027 at no less than 30%, unless you receive an income support payment such as the Age Pension. The page shows how much of your gain this applies to. The [Tax Estimate](#tax-estimate) does not work that extra tax out.

A return of capital lowers the cost base of the units you hold. An AMIT cost base adjustment covers a whole financial year, so it is shared by units between those you still hold and those you sold, or moved to another account, that year. Your statement does not say how much belongs to the units you sold, so this is an estimate. Any decrease above the cost base is a gain in that year, shown as **Payment above the cost base**.

Moving units between your own accounts is not a sale: they keep their dates and costs. Moving them to another person, or into super, counts as a sale at market value. Record it as a sale from one account and a purchase in the other.

This page can differ from the [Realized Gains](reports.md) report, which uses the average cost of all your units instead of parcels.

### Losses

Losses come off first, before the 50% discount, starting with the gains that get no discount. From 1 July 2027 the law sets the order: the gains that accrued up to 30 June 2027 first, then the later ones. Losses left over are carried into the next year.

Monize works out earlier years' losses from the sales you have recorded. If your last tax return shows a different figure, enter it under **Losses from earlier years** and click **Save losses**. Leave the box empty and save to go back to your recorded sales.

### Gains on your investment tax statements

Gains from the [Investment Tax Statements](#investment-tax-statements) for the year are included, so your losses come off them too. The [Tax Estimate](#tax-estimate) already counts those statement gains, so this page tells you the amount to enter there as your net capital gain.

### When the figure is incomplete

If something is missing, such as a purchase or an exchange rate, the page shows the part it can work out, says it is incomplete, and lists what to fix for each holding.

### What is not covered

Property and other assets, coins held in a crypto account, capital gain distributions with no investment tax statement, the indexation method for purchases before 21 September 1999, assets bought before 20 September 1985, rollovers such as scrip-for-scrip takeovers, and small business concessions. Gains on bonds are often taxed as income instead.

From 1 July 2027 the page also leaves out the choice to apportion a gain instead of using the 30 June 2027 value, the concessions for new homes and affordable housing, and indexing an AMIT adjustment on its own date.

---

## Investment Tax Statements

After each financial year ends, the share registry or fund manager sends you a tax statement for every holding: an annual dividend statement for a listed company, or an AMIT member annual (AMMA) statement for an ETF or managed fund. It says what the year's distributions are for tax, which is often not the cash you received: a June distribution is paid in July, a fund can attribute income it never paid out, and franking credits are never paid as cash at all.

![The Investment Tax Statements page](images/taxes-investment-statements.png)

**Investment Tax Statements** holds those figures, one statement per security per investment account per financial year. An investment account stands for one HIN, so if you hold the same ETF on two HINs, enter a statement for each.

### Entering a Statement

1. Open **Tools > Taxes** and click **Investment Tax Statements**.
2. Choose the **Financial year** the statement is for. The page opens on last financial year, since statements arrive after the year ends. Years go back to FY2000.
3. Click **New Statement**. The form's **Financial year** starts as the one on the page; change it there if needed. **Fill from PDF** sets it from the statement unless you have chosen it yourself.
4. Choose the **Investment account (HIN)** and the **Security**. Only investment accounts that hold securities are offered, not the cash half of an investment pair. Accounts are offered for the financial year chosen: those holding units when it ended, and those that sold any during it. Units transferred to another account are offered under the account that received them. Choose an account to see the securities that qualify in it, or a security to see the accounts.
5. For an AMIT (AMMA) statement, click **Fill from PDF** and choose the PDF from the fund or registry. It fills the figures it can read beside each tax return label and the AMIT cost base lines, chooses the security when the statement shows its name or code, and tells you about any it could not fill or a different financial year. Check them against the statement. The file is read inside the app, is not sent anywhere and is not saved. A scan or photo cannot be read.
6. Otherwise, copy each figure from the statement into the matching field. Each field shows the tax return label it belongs to, as the statement's summary does. Leave a field empty when the statement shows nothing for it.
7. Click **Save**.

| Field | Tax return label |
|-------|------------------|
| **Share of net income from trusts (non-primary production)** | 13U |
| **Franked distributions** | 13C (for a company's dividend statement, the franked amount) |
| **Franking credits** | 13Q |
| **TFN amounts withheld** | 13R |
| **Net capital gain** | 18A |
| **Total current year capital gains** | 18H |
| **Assessable foreign source income** | 20E |
| **Other net foreign source income** | 20M (part of 20E) |
| **Foreign income tax offset** | 20O |
| **Cost base increase (shortfall)** and **Cost base decrease (excess)** | Not on the return: the AMIT cost base net amount |

The labels above are for a trust or fund statement. **Statement type** on the form switches to **Company dividend statement (item 11)**, which is chosen for you when the security is a stock. A company statement's figures go to these labels instead:

| Field | Tax return label |
| --- | --- |
| **Unfranked dividends** | 11S |
| **Franked dividends** | 11T |
| **Franking credits** | 11U |
| **TFN amounts withheld** | 11V |

A listed trust, such as a property trust, can show as a stock. Change the statement type to **Trust or fund statement** for it.

To change a statement, click its pencil icon; the account, security and year stay as they are. To remove one, click its bin icon.

### What the Tax Summary Does With It

In the [Tax Summary](reports.md#tax-reports) for that financial year:

- The holding's distributions you recorded as investment transactions (dividends, distributions, reinvestments) are left out, and the statement is counted instead. Fees and taxes on those transactions still count.
- Income goes up by 13U + 13C + 13Q + 18A + 20E. Franking credits are counted as income (the gross-up) and also listed as a tax offset.
- A **From Investment Tax Statements** card shows the total for each label, ready to copy to your return, and the tax offsets and credits: franking credits, the foreign income tax offset and TFN amounts withheld.
- With a **Person** chosen, a statement belongs to the owner of its investment account, and a joint account's statement is shared equally, as every other figure is.

Until a holding has a statement for the year, the Tax Summary counts the distributions you recorded for it, so the figures for the current year are provisional. A distribution recorded as an ordinary deposit, rather than as an investment transaction, is not replaced by a statement.

### What the AMIT Cost Base Adjustment Does

When a statement has a cost base increase or decrease, saving it adds a **Cost Base Adjustment** transaction to that holding on the last day of the financial year (30 June with a July start). It moves no cash and no shares. It changes the holding's cost base by the net amount (increase less decrease), so the average cost on the Holdings page and the gain when you later sell both use the adjusted figure.

- A decrease lowers the cost base, but never below zero. Any amount beyond the cost base is a capital gain on 30 June, shown in [Realized Gains](reports.md).
- An increase raises the cost base of the units you hold on that date. If you held none, it is not applied.
- The transaction is shown in the holding's register but can't be edited, copied or deleted there. Clicking it opens **Investment Tax Statements**. Changing the statement updates the transaction, setting both figures to zero removes it, and deleting the statement removes it.

To see what AMIT has done to a holding before you sell, open the security (**Investments**, then click it). The **Tax statements and AMIT cost base** card shows, for each account, the cost base before AMIT, the AMIT change, the cost base now, the value today and the gain if you sold. It also lists each financial year's increase and decrease. The gain is at average cost and before any capital gains discount, because each parcel's holding period isn't tracked.

> [!WARNING]
> The AMIT excess already includes any tax-deferred amount. If you also recorded a **Return of Capital** for that holding in the same year, the cost base is reduced twice. The statements list flags this so you can delete one of them.

> [!NOTE]
> The figures must be in the same currency as the holding. A statement whose security and account use different currencies can't carry AMIT figures.

