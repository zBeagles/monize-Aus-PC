# Categories and Payees

Categories and payees are the organizational backbone of your financial data. Categories classify *what* the money was for, while payees track *who* the money went to or came from.

---

## Categories

Categories are used to classify transactions by purpose (e.g., "Groceries," "Rent," "Salary"). They form a hierarchical tree structure with parent and child categories.

> [!NOTE]
> A fresh account has no categories. The Categories page then offers **Import Default Categories** or **Create Your Own**. The import asks for a **Country** (Canada, the United Kingdom and the United States add their own tax and benefit categories; **Generic** adds none) and the **Language** the names are created in: English or one of its regional spellings. The result is a set of income and expense categories with subcategories, which you can rename and recolour, and [hide](#hiding-a-category). The import is only possible while you have no categories of your own.

### Category Hierarchy

Categories support parent-child relationships for detailed tracking:

```
Food & Dining (parent)
  |- Groceries (child)
  |- Restaurants (child)
  |- Coffee Shops (child)

Housing (parent)
  |- Rent (child)
  |- Utilities (child)
  |- Maintenance (child)
```

When viewing reports, you can see totals at the parent level (all "Food & Dining") or drill down to individual children (just "Groceries"). A child is shown as `Parent: Child` wherever its parent matters, such as in the category picker.

### Managing Categories

Navigate to **Tools > Categories** to access the category management page.

![The Categories page: totals for all, income, expense and top-level categories above the category tree, each row with its icon, type, count of uses and actions](images/categories-page.png)

Four cards at the top count your **Total Categories**, **Income Categories**, **Expense Categories** and **Top-Level** categories. Below them, **Search categories** finds a category by name (a matching subcategory brings its parent along, and a matching parent brings all of its subcategories), and the **All**, **Expenses**, **Income** and **Transfer** buttons narrow the list by type.

The list shows each category's icon and colour, its **Name**, its **Type**, its **Count** (transactions plus every scheduled transaction, budget line, rule or other record that uses it, the same records that make a delete refuse) and its **Description**. Once you have added people under **Household** in [Settings](settings-and-security.md), an **Owner** column shows each category's [person](#person-on-categories) (its own or its parent's), or a dash where none applies. Click a column header to sort by it. When you act as a delegate, the **Count** leaves out shared-expense people and postings, which you cannot see; deleting still refuses while they use the record. Click a row to open the category's [detail page](#category-detail-page); click the category's name to see its transactions instead (see [Viewing a Category's Transactions](#viewing-a-categorys-transactions)). **Edit**, **Hide** and **Delete** are at the end of each row (in a narrow window, right-click the row to open its actions).

#### Creating a Category

1. Click **+ New Category**
2. Enter the category details:

| Field | Description |
|-------|-------------|
| **Category Name** | Category name (e.g., "Groceries") |
| **Parent Category** | Optional parent for nesting; leave it on **No parent (top-level)** for a top-level category |
| **Type** | **Expense**, **Income** or **Transfer**. A subcategory always has its parent's type (**Type inherited from parent**) |
| **Automatic sign** | Whether an amount you type is given the category's sign (see [Automatic Sign](#automatic-sign)) |
| **Tax deductible** | Expense categories only: count the category's spending as a deduction in the **Tax Summary** report (see [Tax Deductible Categories](#tax-deductible-categories)) |
| **Tax excluded** | Income and expense categories: leave the category out of the **Tax Summary** report altogether (see [Tax Excluded Categories](#tax-excluded-categories)) |
| **Colour** | A colour for reports and charts, picked from the palette, or none. A subcategory can **Inherit from parent** |
| **Icon** | An icon drawn beside the category's name, or **No icon** |
| **Description (optional)** | A note about what belongs in the category |

3. Click **Create Category**

#### Colours and Icons

A category's colour and icon appear in the category list, on its detail page, in the transaction register and in charts. A subcategory with no colour or icon of its own uses its parent's (the list says **Inherited from parent** when you point at it), so you can colour a whole branch by colouring its parent. In the category list at the **Dense** row density, the icon is reduced to a coloured dot.

The **Icon** field opens a picker of more than 2,000 icons. Before you type anything, it shows a **Suggested** row of icons that fit the category's name (a category named **Groceries** suggests a shopping cart, **Gas** a fuel pump), then a **Common** set of everyday finance icons. Type in the search field to find any icon by what it shows or what it is for: **food**, **pet** or **insurance**. A long list of matches stops at the first 120, so keep typing to narrow it, and press **Enter** to pick the first one. The same picker sets the icon of a tag and of a custom or investment report. Suggestions and search understand English words only.

![The icon picker open for a category named Groceries, with suggested icons above the Common set](images/categories-icon-picker.png)

#### Editing a Category

Click **Edit** on a category's row, or **Edit** on its detail page, to change any of the fields above, then click **Update Category**. Changing a top-level category's type changes the type of all of its subcategories too. A category's type cannot be changed, nor the category moved under a parent of another type, while a transaction, a scheduled transaction or a setting (a payee's default, an asset account's category, a loan's interest category) holds it or one of its subcategories and would no longer fit; Monize refuses and nothing changes. A category cannot be moved under itself or under one of its own subcategories.

![The Edit Category dialog for a subcategory, with its type, colour and automatic sign inherited from its parent](images/categories-edit-dialog.png)

#### Default categories are hidden, not deleted

The categories Monize comes with are marked **Default**. Once you have any category of your own, every missing default is added each time Monize starts, and after an import or a backup restore. A category you already have under the same name is used instead of adding a second one. One you renamed before it was marked may not be recognised, in which case the default is added beside it and you can hide whichever you do not want.

Automobile insurance is the default **Insurance** subcategory of **Automobile**, and **Healthcare** holds **Disability** and **Insurance** (health insurance, formerly **Health**). Categories you already have in the old places under **Insurance** are moved there, with their transactions, the next time Monize starts or after a restore. One whose new place already has a category of that name stays where it is as your own.

**TV Streaming Service** is a default subcategory of **Leisure**. It replaces **Streaming Services** under **Bills**, which is moved and renamed in the same way.

A default category can be [hidden](#hiding-a-category) but has no **Delete**.

#### Hiding a Category

Click **Hide** on any category's row or detail page, default or your own (system categories excepted). A hidden category and its subcategories are left out of the lists you choose categories from. Nothing else changes: transactions, scheduled bills and deposits, budgets, rules, payee defaults and reports keep using it, and an imported file that names it still files under it without showing it again.

A record that already has a hidden category keeps showing it. The Categories page shows it greyed out and marked **Hidden**; click **Unhide** to offer it again, along with its subcategories and parents.

#### Deleting a Category

Click **Delete** on a category's row or detail page. Monize first checks how many records use the category (transactions, scheduled bills and deposits, budgets, rules, reports and more):

- If none do, the dialog says the category can be safely deleted.
- If transactions or scheduled bills and deposits use it, choose where they go under **Reassign to:** another category, or **Leave uncategorized**. They are moved and the category is deleted in one step. The picker is shown only when there is something to move.
- If something else still uses the category, the delete is refused and nothing is moved. The dialog lists what uses it, with a link to each kind: budgets, rules, reports, email receipt profiles, payroll deductions, loan accounts and shared-expense postings. Change or remove those, then delete the category again.

![The delete dialog for a category in use, offering to reassign its transactions to another category](images/categories-delete-dialog.png)

A category that still has subcategories cannot be deleted: move or delete its subcategories first. Payees that used the deleted category as their [default category](#default-categories) are left without one. Deleting cannot be undone from the dialog.

There is no separate merge for categories: to merge one category into another, delete it and reassign its transactions to the category you keep.

### Category Detail Page

Each category has a detail page with its history and analytics. Click a row on the Categories page to open it.

![A category's detail page: spending this year, the monthly average, the monthly totals chart, and the category's key information with the payees that use it as their default](images/categories-detail.png)

The header shows the category's name, icon and type (and **System** for a system category), with **View Transactions**, **Edit**, **Hide** and **Delete**. The name is also a switcher: click it to filter your categories and jump to another without going back to the list. On a phone or tablet, once you scroll the name away, the header bar reads **Categories – *category name*** with a chevron that opens the same menu. Below it, the page has these tabs:

- **Overview**: **Spent This Year** (or **Received This Year** for an income category) compared with the same period last year, the **Monthly Average**, the **Average Transaction**, the number of **Transactions** and the **Last Transaction**; a chart of the monthly totals; **Top Payees** over the last 12 months or all time; the **Subcategories** breakdown with each one's share; the accounts it was **Paid From**; the **Upcoming Scheduled** bills and deposits in the category; a **Tag Breakdown** of the category's spending by the values of a [tag key](tags.md#keyvalue-tags); the category's **Key Information** (type, parent, subcategories, payees, first and largest transaction (the largest is compared in your reporting currency, and shown as unknown when a currency has no rate), the payees that use it as their default category); and its **Seasonality**, the typical cost of each month of the year once there is enough history.
- **Transactions**: every transaction in the category, editable in place, with **Open in the register** to see them on the Transactions page.
- **Subcategories** (for a category that has some): each subcategory with its total and its number of transactions.

Amounts in another currency are converted to your default currency, and the page says so.

### Viewing a Category's Transactions

Click a category's name on the Categories page (or **View Transactions** on its detail page) to open the Transactions page filtered to that category, so you can review every transaction assigned to it without setting up the filter by hand.

### Income, Expense and Transfer Categories

Each category has one of three types:

- **Income categories** -- Salary, freelance income, investment returns, etc.
- **Expense categories** -- Groceries, rent, utilities, entertainment, etc.
- **Transfer categories** -- what a movement between your own accounts was for: Investment Contributions, Credit Card Payments, Savings Contributions and the like.

Income and Expense determine how transactions are counted in reports (income vs. expenses charts). A Transfer category is neither: a transfer is not income or spending, so it never enters those totals. A Transfer category goes **only on a transfer**; Monize does not offer it on an ordinary transaction or on a split's category line, and refuses it there. The default categories include a short **Transfers** group; you can rename, recolour or hide it, and **Create Your Own** works for Transfer categories too. A subcategory takes its parent's type, so a Transfer category's children are Transfer categories.

An Expense category is also what a fee or a tax on an [investment transaction](investments.md#fees-and-taxes) takes, and an Income category is what a dividend, interest or other distribution takes. A category an investment transaction uses keeps that type: change its type only after moving those fees, taxes or distributions elsewhere. Deleting a category leaves the fees, taxes and distributions that used it uncategorized, with their amounts unchanged; choosing another category under **Reassign to:** moves them to it, provided it is an Expense category for fees and taxes and an Income category for distributions (otherwise nothing is moved and the dialog says why). The dialog counts them with the transactions it moves.

Nothing about your existing data changes: your Income and Expense categories, and the categories your transfers already carry, stay as they are.

### Automatic Sign

With **Automatic sign** on, an amount you type for a transaction in the category is made negative for an expense category and positive for an income category, so you never have to type the minus sign. Turn it off (**Disabled**) for a category that holds money in both directions, such as refunds you file under the same category as the purchase; the amount is then kept exactly as you enter it. A subcategory can **Inherit from parent**, and the form shows which state it inherits.

The default insurance, groceries, car registration, electricity, clothing, healthcare and tax categories start with it off, so type the minus sign (or press **+/-**) when you pay one of them.

When a category's automatic sign converts the amount you typed, the transaction form shows a notice the first time in each entry, with links to the category's settings and to the switch that turns the notice off. That switch is **Warn when a category's automatic sign changes an amount** in Settings > Preferences.

### Tax Deductible Categories

Turn on **Tax deductible** for each expense category whose spending you can claim, such as work-related expenses, donations or a tax agent's fee. The [Tax Summary](reports.md#tax-reports) report lists those categories under **Potentially Tax-Deductible Expenses** and adds them up. A subcategory of a deductible category counts too: its switch is greyed out and shows "Takes on parent setting", and you cannot turn it off there, only on the parent; you can also turn the setting on for a single subcategory. Nothing is deductible until you mark it: Monize never guesses from a category's name.

The category list has a **Tax deductible** and a **Tax excluded** column, with a tick against each category that has the setting. A grey tick means the setting comes from a parent category; point at it to see which one.

### Tax Excluded Categories

Turn on **Tax excluded** for a category that has nothing to do with your tax, such as gifts or an inheritance you receive, or personal spending you track but never claim. The [Tax Summary](reports.md#tax-reports) report then leaves the category out altogether: its income is not counted in taxable income, and its spending is not counted as an expense or a deduction, even when the category is also marked **Tax deductible**. A subcategory of an excluded category is left out too: its switch is greyed out and shows "Takes on parent setting", and you cannot turn it off there, only on the parent. You can still exclude a single subcategory of a category that is counted. The setting changes only the Tax Summary; every other report still counts the category as usual.

When you import the default categories, **Tax deductible** starts on for Business, Charitable Donations, Investment Property Expenses and Other Tax Deductions. **Tax excluded** starts on for every other expense category except Taxes, and for Property Value Changes, Retirement Income and the Tax-Exempt Interest subcategory. Every other income category, including Investment Property Income, starts counted. Change any of them on its category form. Categories you already have are not changed.

Franking credits are not a category. Enter them under [Investment Tax Statements](taxes.md#investment-tax-statements), and the Tax Summary adds each credit to your income and lists it as a tax offset. Older versions had a **Franking Credits** default category: it is removed if nothing uses it, and one you have used is kept as an ordinary category that you can delete.

### Person on Categories

Once you have added people under **Household** in [Settings](settings-and-security.md), a category the Tax Summary counts (not **Tax excluded**) has a **Person** field. It says whose income or expense the category is on the [Tax Summary](reports.md#tax-reports) when you pick one person there. Use it to split a joint account: for example, make **Salary - Alex** and **Salary - Sam** subcategories, set each one's person, and categorise each pay into its own. A subcategory left on **Not assigned** takes its parent's person. The person on a category does not apply to investment and super accounts: their transactions always belong to the account's owner.

### Categories on Transfers

Transfers move money between your own accounts, so they are never counted as income or expense. You can still optionally assign a category to a transfer, and it may be either a **Transfer category** or, as before, an Income or Expense category.

- **One category per transfer.** The category belongs to the transfer as a whole: set, change or remove it on either side and both sides follow. A transfer to another person's account, shared with you, keeps one category for each of you: your change affects your side only.
- **A split's transfer line can carry a category too**, in the split editor, the same as a transfer entered on its own. Its category line counterpart rules do not change: an ordinary row or a split's category line takes only Income or Expense.
- **Where it shows.** In the [Monthly & Yearly Breakdown](reports.md#spending-reports) a transfer with a Transfer category appears in the **Transfers** group under that category, as an outgoing and an incoming row; every other transfer stays in its per-account row. A budget line can name a Transfer category (see [Budgets](budgets.md#a-budget-line-on-a-transfer-category)). The category's detail page and the Transactions page filter treat it as a transfer category, and its detail page shows **Outgoing This Year**, **Incoming This Year** and **Net This Year**.
- **Rules** can set a category of any type on a transfer. A payee's default category is never applied to a transfer.

A transfer that holds an Income or Expense category keeps counting wherever it counted before; Monize does not warn about it or change it.

### System Categories

A category marked **(System)** cannot be edited or deleted; the list and the detail page mark it as such. The categories you create, and the default ones, can be changed freely; default ones can only be [hidden](#hiding-a-category), not deleted.

---

## Payees

Payees represent the people, businesses, or entities you transact with. Every transaction can optionally be assigned a payee.

### Managing Payees

Navigate to **Tools > Payees** to access the payee management page.

![The Payees page: counts of all, active and inactive payees and those without a default category, above the list with each payee's logo, default category, count of uses and last use](images/payees-page.png)

Four cards at the top count your **Total Payees**, the **Active** and **Inactive** ones, and those **Without Category**. Below them:

- **Search payees** finds a payee by name.
- **Status**: **All**, **Active** or **Inactive**.
- **Default Category**: **All Payees**, **No Default Category**, or **Uncategorized Txns** (payees that have transactions without a category).

The list shows each payee's logo, **Name**, **Default Category**, **Count** (transactions plus every scheduled transaction, warranty, rule or other record that uses it), number of **Aliases**, **Last Used** date, **Created** date, **Status** and **Notes**; which columns fit depends on the width of the screen. A payee with uncategorized transactions shows how many beside its name. Click a column header to sort by it. When you act as a delegate, the **Count** leaves out shared-expense people and postings, which you cannot see; deleting still refuses while they use the payee. Click a row to open the payee's [detail page](#payee-detail-page); click the payee's name to see its transactions instead. Each row has **Merge**, **Edit** and **Delete** (**Reactivate** in place of **Merge** for an inactive payee).

The **Maintenance** menu beside **+ New Payee** holds the bulk tools: **Auto-Merge Payees**, **Deactivate Unused**, **Delete Unused Payees**, **Auto-Assign Categories**, **Apply Default Categories**, **Ignored words** and **Payee Lookup settings**, each described below.

#### Ignored words

Bank statements often pad a payee name with words that are not part of it, such as *EFTPOS* or *VISA PURCHASE*. Choose **Maintenance > Ignored words** and add each word or phrase to leave out. It is then removed from payee names when you import a QIF, OFX or CSV file or sync a bank account.

- Only whole words match (ignoring *POS* leaves *Post Office* alone), and letter case does not matter.
- An existing payee or alias that matches the name as the bank wrote it still wins.
- The bank's original text is added to the transaction's description, so nothing is lost.
- Existing payees and transactions are not changed, and a name made up of ignored words only is kept as it is.

#### Creating a Payee

1. Click **+ New Payee**
2. Enter the payee details:

| Field | Description |
|-------|-------------|
| **Payee Name** | Payee name (e.g., "Amazon", "City Hydro") |
| **Default Category** | Auto-assigned category for new transactions with this payee, or a **Transfer to:** account |
| **Website** | The payee's website (see [Payee Contact Details](#payee-contact-details)) |
| **Address** | The payee's address |
| **Email** | The payee's email address |
| **Phone** | The payee's phone number, with its country code |
| **Notes (optional)** | Optional notes about the payee |
| **Aliases** | Wildcard patterns for matching imported transaction names (see [Payee Aliases](#payee-aliases)) |

3. Click **Create Payee**

You can add aliases directly during payee creation -- there is no need to save the payee first and then edit it to add aliases.

Payees can also be created inline when creating a transaction -- if you type a name that does not exist, you can create it on the fly. If the name you type belongs to a payee you deactivated, Monize offers to **Reactivate** it instead of creating a duplicate.

#### Editing a Payee

Click **Edit** on a payee's row, or on its detail page, to change its name, default category, contact details, notes or aliases, then click **Update Payee**.

![The Edit Payee dialog with the payee's default category, contact details, notes and aliases](images/payees-edit-dialog.png)

When you set or change the default category of a payee that already has transactions, **Apply this category to existing transactions** lets you choose what happens to them: **Don't change existing transactions**, **Only transactions without a category**, or **All transactions** (each with its count). Transfers and split transactions are never changed.

#### Deleting a Payee

Click **Delete** on a payee's row and confirm. Only a payee that nothing uses can be deleted. If a transaction, a scheduled transaction, a warranty, a rule, a saved report, a pending AI review proposal or another record still uses it, the dialog says **Cannot delete** and lists each kind with a count and a link. For a payee that is still in use, [merge](#merging-payees) it into another payee, or [deactivate](#deactivating-unused-payees) it to hide it from the payee lists while keeping its history.

### Payee Detail Page

Each payee has a detail page with its history, its contact details and its aliases. Click a row on the Payees page to open it.

![A payee's detail page: spending this year, the average transaction, the monthly totals chart, and the payee's key information with its contact details](images/payees-detail.png)

The header shows the payee's logo and name (the logo links to its website), **Inactive** for a deactivated payee, and **View Transactions**, **Merge**, **Edit** and **Deactivate** (or **Reactivate**). The name is also a switcher: click it to filter your active payees and jump to another (inactive payees are not listed). On a phone or tablet, once you scroll the name away, the header bar reads **Payees – *payee name*** with a chevron that opens the same menu. Below it, the page has three tabs:

- **Overview**: **Spent This Year** (or **Received This Year**) compared with the same period last year, the **Average Transaction**, the number of **Transactions**, the **Last Transaction**, the **Recurring** charge Monize detects (its cadence and usual amount, and whether the price went up or down), and the number of **Uncategorized** transactions (click it to apply the default category to them, or to set one); a chart of the monthly totals; **Top Categories** over the last 12 months or all time; the accounts it was **Paid From**; **Bills & Recurring**, the pattern detected over the last 12 months and the next scheduled bill; the payee's **Key Information** (default category, status, first, last and largest transaction (the largest is compared in your reporting currency, and shown as unknown when a currency has no rate), aliases, website, address, phone, email and notes, with **Look up contact details**); and its **Seasonality**.
- **Transactions**: every transaction with the payee, editable in place, with **Open in the register**.
- **Aliases**: the payee's [aliases](#payee-aliases), to add or remove.

### Payee Logos

Payees show a brand **logo** beside their name: in the payee list, on the detail page, in the register and on warranties. Monize finds it from the payee's **website**, fetching the site's icon on the server and keeping a copy, so your browser never contacts the business to draw it. A payee without a website, or whose site has no usable icon, shows its initial instead.

### Default Categories

One of the most powerful features of payees is the **default category**. When you assign a default category to a payee:

1. The next time you create a transaction for that payee, the category is automatically filled in
2. This saves time and ensures consistent categorization
3. You can always override the default for individual transactions
4. During [import](importing-transactions.md), the default category is applied automatically when the payee is matched

For example, if you set "Loblaws" with a default category of "Groceries," every new transaction to Loblaws will automatically be categorized as Groceries.

#### A default destination account

The same **Default Category** list ends with **Transfer to:** each of your open accounts. Choose one for a payee you pay by moving money, such as a credit card you pay off from a transaction account. Then picking that payee on a new transaction opens the **Transfer** tab with the payee and the **To Account** filled in; the money comes from the account you are entering it in. A new scheduled transaction works the same way, and picking the payee on the Transfer tab fills an empty **To Account**. A payee has either a category or a destination account, not both. Imports do not turn their rows into transfers.

A payee without a default category is not left blank: a new transaction for it starts with the category of the payee's most recent transaction, which you can change before saving. A default category, once set, always takes precedence.

**Maintenance > Apply Default Categories** catches up on the past in one step: it categorizes every uncategorized transaction with its payee's default category, across all payees, after telling you how many transactions and payees it will change. Manually categorized transactions, transfers and split transactions are left unchanged.

To fill in a category by something other than the payee (an amount, an account, a word in the description), use a rule; see [Tags and Rules](tags.md#tags-and-rules).

### Payee Contact Details

A payee can carry a **website**, **address**, **email** and **phone number** alongside its name. They appear on the payee form and on the payee's detail page, and an address is clickable -- it opens in your device's map app, or on a desktop in the map service you chose under **Settings > Preferences > Map provider for addresses**.

Phone numbers are stored in one international form, so the same payee reads the same way whichever country you looked it up in. A number without a country code is refused with an example (`+1 206 448 8762`).

You can type them in yourself, or let Monize find them (see below).

### Payee Lookup

Rather than typing a payee's contact details in, Monize can look them up for you.

#### Looking Up a Payee

The lookup buttons appear once a lookup source is switched on (see [Configuring the Lookup](#configuring-the-lookup)).

- On the payee form (and on the transaction page when you create a new payee), click **Look up details**. The fields it fills in are listed under **Suggested by lookup** (and the ones it changed under **Replaced by lookup**); **Undo lookup changes** puts them back. Nothing is saved until you save the form.
- On a payee's detail page, click **Look up contact details**. A **Confirm contact details** dialog shows each proposed value marked **Add** or **Replace**, and nothing is saved until you click **Save**. Where the name matches more than one business, it asks you to choose the one you pay.

![The Confirm contact details dialog, listing each value the lookup found as Add or Replace](images/payees-contact-lookup.png)

Monize sends the payee's name, together with any notes, website, address, email and phone it already has, so the lookup can tell the right business and the right branch apart. A lookup that fails says so, rather than reporting that nothing was found.

A lookup can also run **automatically** when you create a new payee -- see [Automatic payee contact lookup](settings-and-security.md#automatic-payee-contact-lookup).

#### Configuring the Lookup

The lookup is answered by one of two sources -- **Google Places** (directory facts, no email address) or an **AI provider** you have configured (can find an email address, costs a model call). You can reach the same settings panel from either place:

- **Tools > Payees > Maintenance > Payee Lookup settings**
- **Settings > Payee Lookup**

![The Payee Lookup settings opened from the Payees page's Maintenance menu](images/payees-lookup-settings.png)

They render the same controls, so it does not matter which you use. The full reference -- the two sources, their on/off switches, source ordering, pinning a particular AI provider, and the automatic-lookup toggle -- is on the settings page: **[Payee Lookup](settings-and-security.md#payee-lookup)**.

#### Setting up Google Places

Google Places answers a payee lookup from Google's business directory. It needs an API key from a Google Cloud project with **Places API (New)** enabled, restricted **by IP address** rather than by HTTP referrer -- Monize calls Google from the server, not from your browser.

The step-by-step setup, the monthly request limit and its 1,000-request default and troubleshooting are documented on the settings page:

> **[Setting up Google Places](settings-and-security.md#setting-up-google-places)** -- on the [Settings and Security](settings-and-security.md) page.

Once a key is saved, the **Payee Lookup settings** panel shows how many of this month's requests you have used. When the limit is spent, lookups fall back to your AI provider if you have one switched on; the payee form says so directly -- *"This month's Google Places lookups are used up. Raise the limit in Payee lookup settings, or wait until next month."*

### Payee Aliases

Payee aliases let you map multiple variations of a payee name to a single canonical payee. This is especially useful for imported transactions, where banks often append location codes, reference numbers, or other suffixes to payee names.

#### How Aliases Work

When a transaction is imported (via CSV, OFX/QFX, or QIF), Monize resolves the payee name in this order:

1. **Exact name match** -- If a payee with the same name exists, use it
2. **Alias match** -- If a payee alias pattern matches the imported name, use the canonical payee
3. **Create new** -- If no match is found, create a new payee

When an alias matches, the transaction is assigned to the alias's parent payee, and that payee's default category is applied. When a file import replaces a name this way, the original name is added to the transaction's description, after any text already there (a description too long to take it is left as it is).

#### Creating Aliases

Aliases are managed in the **Aliases** section of the payee form, or on the **Aliases** tab of the payee's detail page:

1. Navigate to **Tools > Payees**
2. Click **Edit** on a payee (or open the payee and choose the **Aliases** tab)
3. In the **Aliases** section, type a pattern and click **Add** (or press Enter)

#### Wildcard Patterns

Aliases support the `*` wildcard character, which matches zero or more characters. Matching is case-insensitive.

| Pattern | Matches | Does Not Match |
|---------|---------|----------------|
| `STARBUCKS*` | "STARBUCKS", "STARBUCKS #1234", "STARBUCKS MAIN ST" | "MY STARBUCKS" |
| `*Amazon*` | "Amazon", "Amazon AWS", "Pay Amazon" | -- |
| `SHELL*STATION` | "Shell Fuel Station", "SHELL GAS STATION #45" | "Shell" |
| `Tim Hortons` | "Tim Hortons" (exact, case-insensitive) | "Tim Hortons #1234" |

> [!TIP]
> Set up aliases for your most common payees before importing transactions. For example, create a "Starbucks" payee with alias `STARBUCKS*` to catch all Starbucks locations in your bank file.

#### Make Alias From a Transaction

Beside the **Payee** field of a transaction, in the register's row editor and in the full form (not for a transfer, a joint account or while acting as a delegate), **Make alias** turns the name in the field into an alias of another payee. Search for the payee it belongs to, or type a new name to create one, then confirm. The field then holds that payee; save the transaction to keep it.

If the name is already a payee of its own, the dialog says so: confirming merges it into the payee you chose, moving all of its transactions, adding its name as an alias and deleting the old payee. This happens straight away.

#### Merging Payees an Alias Matches

When you save a new alias and other active payees you already have match it, Monize lists them and offers to merge them into the alias's payee. Nothing is merged unless you choose **Merge**. Their old names are added to the descriptions of the moved transactions and bills.

#### Managing Aliases

- Aliases are displayed alphabetically below the alias input field
- Click **Remove** next to any alias to delete it
- Each payee can have multiple aliases, and one alias belongs to only one payee

### Merging Payees

If you have duplicate payees (e.g., "Amazon" and "Amazon.com"), you can merge them to consolidate all transactions under a single payee.

#### How to Merge

1. Navigate to **Tools > Payees**
2. Click **Merge** on the payee you want to eliminate (or **Merge** on its detail page)
3. In the **Merge Payee** dialog:
   - The payee being merged away is shown under **Merge from (will be deleted)**, with how many transactions will move
   - Select the payee to keep under **Merge into (target payee)**
   - Leave **Add "..." as an alias on the target payee** ticked (the default) so future imports with the old name match the payee you keep
   - The dialog lists what will happen under **This will:**
4. Click **Merge Payee**

The old payee name is added to the description of each moved transaction and bill, after any text already there.

![The Merge Payee dialog moving one payee's transactions into another, with the old name added as an alias](images/payees-merge-dialog.png)

#### What Happens During a Merge

| Action | Detail |
|--------|--------|
| **Transactions reassigned** | All transactions from the source payee are moved to the target payee |
| **Scheduled transactions reassigned** | All scheduled transactions from the source are moved to the target |
| **Aliases moved** | The source payee's aliases now belong to the target payee |
| **Everything else linked moved** | Warranties, email receipt parsers, a loan's overpayment payee and shared-expense people linked to the source now point at the target |
| **Alias created** (optional) | The source payee's name is added as an alias on the target payee |
| **Source deleted** | The source payee itself is permanently deleted; nothing that pointed at it is left without a payee |

> **Example:** You have "Tim Hortons" (50 transactions) and "TIM HORTONS #1234" (3 transactions). Merge "TIM HORTONS #1234" into "Tim Hortons" with the alias option ticked. Result: "Tim Hortons" now has 53 transactions and an alias `TIM HORTONS #1234` that will catch future imports with that name.

Only an active payee can be merged; reactivate an inactive one first.

### Auto-Merge Payees

While [Merging Payees](#merging-payees) handles duplicates one at a time, **Auto-Merge** is a bulk tool that scans your entire payee list and groups the name variants that build on one another (for example "Lidl", "LIDL sp. z o.o." and "LIDL WARSZAWA 0421") so you can consolidate them all in a single pass. Payees that merely share a common word (like "Royal Electric" and "Royal City Nursery") are kept apart.

#### Running the Scan

1. Choose **Maintenance > Auto-Merge Payees** on the Payees page
2. Configure how the scan finds groups:

| Setting | Description |
|---------|-------------|
| **Minimum Group Size** | The smallest number of payees a group must contain to be suggested (2 to 10, default 2) |
| **Similarity Threshold** | Spelling tolerance: lower it to also group near-matches like LIDL / LIDI; 100% requires an exact keyword match (50% to 100%, default 85%) |
| **Minimum Keyword Length** | Keywords shorter than this are ignored when grouping (2 to 6, default 3) |
| **Include inactive payees** | When on, deactivated payees are included in the scan |
| **Only merge payees in the same category** | Keeps payees apart when their categories differ, at the **Category** or **Subcategory** level, to reduce false matches |
| **Ignore common words** | Does not anchor groups on generic words (Restaurant, Cafe, country names) or on a leading word many different payees start with; **Common-word sensitivity** sets how many variants make a word common |

3. Click **Preview Groups** to see the suggested groups

![The Auto-Merge Payees dialog: the backup recommendation, the settings of the scan and the result of Preview Groups](images/payees-auto-merge.png)

To keep a record of the names that disappear, **Keep the old payee name in the description**, above the groups, is on by default; turn it off if you do not want it. Every transaction and bill whose payee name changes then gets the previous name added to its description; an existing description is kept, with the name added after a semicolon. A description too long to take the name is left as it is.

> [!TIP]
> Auto-Merge makes sweeping changes across many payees at once. The dialog recommends creating a backup first, so you can roll back if a group merges more than you intended.

#### Reviewing and Applying Groups

Groups start de-selected, so you opt in to each merge deliberately. For every group you want to apply:

- Tick **Include this group**
- Choose which payee to keep (**Keep this payee**); the rest are merged into it
- Optionally untick individual members you do not want merged (**Include in merge**)
- Edit the name to **Keep as payee** and the **Alias for future imports** (a wildcard such as `*LIDL*`) if you wish
- Pick a **Default category (optional)** for the resulting payee
- Optionally tick **Also categorize N existing uncategorized transactions** to back-fill that category

Click **Merge N Groups**. Each selected group is merged into its chosen payee exactly as a single [merge](#what-happens-during-a-merge) is (transactions, scheduled transactions, aliases, warranties, receipt parsers, loan overpayment payees and shared-expense people all move to it), the alias is created, and the default category (and optional back-fill) is applied. Groups are merged independently, so if one group fails (for example an alias is already in use) the rest still succeed, and you are told exactly what conflicted.

### Deleting Unused Payees

Choose **Maintenance > Delete Unused Payees** to delete, in one step, the payees that have no transactions, bills or other uses and no aliases. All are ticked to begin with; untick any you want to keep, then click **Delete**. Undo restores one payee at a time, and only your latest 100 actions can be undone.

A payee you merge into another is deleted by the merge. When you make an alias, a payee whose name the alias matches is also deleted if nothing uses it and it has no aliases of its own.

### Deactivating Unused Payees

Over time, you may accumulate payees that are no longer relevant. Rather than deleting them, you can deactivate them. Deactivated payees are hidden from the payee dropdowns but remain on existing transactions.

#### Bulk Deactivation

1. Choose **Maintenance > Deactivate Unused** on the Payees page
2. Configure the criteria:
   - **N or fewer transactions** -- Include payees with this many transactions or fewer (0-20, default 3)
   - **Last used more than ... ago** -- Include payees not used since this long ago, or never used (6-120 months, default 12)
3. Click **Preview Unused Payees** to see candidates
4. Review the list, which shows each payee's name, transaction count, and last used date (or **Never used**)
5. Use **Select all** / **Select none** or tick individual payees
6. Click **Deactivate N Payees**

![The Deactivate Unused Payees dialog with its criteria and the candidates it found](images/payees-deactivate-unused.png)

A single payee can also be deactivated with **Deactivate** on its detail page.

#### Reactivating a Payee

To reactivate a deactivated payee:

1. Set the payee list's **Status** filter to **Inactive**
2. Click **Reactivate** on the payee's row

The payee is active again straight away. You can also click **Reactivate** on its detail page, or type its name in a transaction, where Monize offers to reactivate it.

### Auto-Assign Default Categories

Monize can analyze your transaction history to suggest default categories for payees.

1. Choose **Maintenance > Auto-Assign Categories** on the Payees page
2. Configure the criteria:
   - **Minimum Transactions** -- Only consider payees with at least this many transactions (1-50, default 10)
   - **Category Match Percentage** -- The category must be used in at least this percentage of the payee's transactions (50-100%, default 75%)
   - **Only payees without a default category** -- On by default
3. Click **Preview Suggestions** to see candidates
4. Each suggestion shows the payee name, suggested category, and match percentage (colour-coded: green for 90%+, blue for 75%+, yellow for below 75%)
5. Select the suggestions you want to apply
6. Optionally tick **Also categorize N existing uncategorized transactions** to apply the chosen categories to the selected payees' uncategorized transactions; without it, the category only affects new transactions going forward
7. Click **Apply to N Payees**

![The Auto-Assign Default Categories dialog: its criteria, and the result of Preview Suggestions](images/payees-auto-assign.png)

### Payee Auto-Complete

When typing a payee name in the transaction form, Monize suggests existing payees matching your typed text, with the payees you use most and most recently first. Inactive payees are left out. This makes data entry faster and more consistent.

The payee list's **Last Used** column shows the date of each payee's most recent transaction, making it easy to identify stale payees.

### Sort Preferences

Sort preferences on the Payees, Categories, Tags, Currencies, and Securities pages are saved in your browser. Your chosen sort column and direction persist between visits so you do not need to re-sort each time you open the page.
