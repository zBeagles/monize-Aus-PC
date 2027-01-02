# Email Receipts

Monize can read **order confirmations from a mailbox** and turn them into itemized transactions: it finds the bank transaction the email belongs to, fills in the line items, and shows you what it proposes before anything changes.

Connecting a mailbox is optional. You can [upload exported emails](#importing-archived-emails) on the **Mailbox** tab, or [PayPal and Amazon files](#importing-paypal-and-amazon-exports) in **Import Transactions**, without one.

A bank row says how much and when, not what you bought. An order email says both, so a single Amazon.ca charge can become a split with one line for each thing you bought, each with its own category, and the order number in the description.

This page covers the **Email Receipts** hub (its tabs, the emails it has read, the profiles that read them and the proposals waiting for you), then **connecting the mailbox** -- a Gmail account above all, since Google's rules decide how you should connect, then any other IMAP server -- and what to do when the connection fails.

---

## How It Works

- **Where it lives.** **Email Receipts** is under **Tools** in the main menu, with four tabs: **Overview**, **Mailbox**, **Profiles** and **Emails**. The Settings page has an **Email Receipts** card that leads to it, and **Settings > Email Receipts** opens the **Mailbox** tab.
- **What it reads.** Order confirmations are read from a dedicated mailbox over IMAP. Monize **only reads** it: it never changes, moves or deletes a message, and it opens the folder read-only. Old emails can also be uploaded as files (see [Importing Archived Emails](#importing-archived-emails)).
- **How often.** With **Read the receipt mailbox automatically** on (under **Settings > Tools and Security**), the folder is read every 15 minutes. **Poll now** reads it on demand at any time.
- **Use a dedicated mailbox.** Every message in the folder is read, so it should hold nothing but order confirmations. With Gmail the natural "dedicated mailbox" is a **label**: create a filter that applies a label such as `Receipts` to the shops' confirmations, and point Monize at that label. Gmail labels appear to IMAP as folders (a nested label is written `Parent/Child`).
- **Forwarded emails count.** An email you forward from your main mailbox is read by its original sender and date, so forwarding the shops' confirmations to the dedicated mailbox works.
- **Who can use it.** The account owner only. A delegate sees neither the hub nor the mailbox settings. In demo mode, connecting a mailbox and writing profiles are turned off.

### From Email to Transaction

Each email goes through the same steps:

1. **Read.** The **profile** for the email's sender reads the total, the line items, the order number and so on (see [Profiles](#profiles)). An email with no profile can still be read when it carries an order as structured data (schema.org markup that mail clients use for their order cards); many large shops include it. With **AI mode** set to **Automatic**, the AI can also help (see [Mailbox Settings](#mailbox-settings)).
2. **Match.** Monize looks for the bank transaction the email paid for: by the order number or a reference in the transaction's text, by the amount and the payee, or by the amount within a few days of the purchase.
3. **Propose.** It proposes a change to that transaction: a split with one line per item and a category for each, the payee and a description. The proposal waits in the [AI review inbox](#reviewing-and-approving-proposals).
4. **Approve.** Nothing changes in your register until you approve the proposal, unless you turned on **Apply proposals automatically** and the email met its strict conditions.

---

## The Email Receipts Hub

### Overview

![The Overview tab: the mailbox's state, the number of stored emails, the proposals waiting for approval, the approved profiles, and the senders without a profile](images/email-receipts-overview.png)

The **Overview** tab sums up the state of things:

- **Mailbox**: whether it is **Polling**, **Polling is off**, its **Last poll failed** or it is **Not connected**, how it signs in, and its last successful poll or last error.
- **Emails**: how many are stored, and how many can be processed again.
- **Proposals**: how many wait for your approval, with **Review the proposals**.
- **Profiles**: how many are approved, and how many drafts wait for your approval.
- **Senders without a profile**: each sender domain whose emails no profile reads, with **Create a profile**, which opens the [profile wizard](#creating-a-profile-with-the-wizard) for it.

Until a mailbox is connected, emails are stored and a profile is approved, the tab opens with **Get started with email receipts**: four steps (connect a mailbox, fetch the emails, create a profile for a sender, review the proposals), each with a link to where it is done.

### Emails

![The Emails tab: the search box, the state and sender filters, and the list of emails with the transaction each one matched and its state](images/email-receipts-emails.png)

The **Emails** tab lists every email Monize has read, newest first, with the transaction it matched and its **State**:

| State | Meaning |
|-------|---------|
| **Waiting to be read** | Stored, not processed yet |
| **No profile** | No profile reads this sender, and the email carries no structured order |
| **Could not be read** | Its profile found no total, no items, or items that do not add up |
| **No transaction found** | No bank transaction fits it (yet: the bank may post it later) |
| **Several transactions fit** | More than one transaction fits equally well; choose the right one |
| **Another request is open** | The transaction already has an open review request |
| **Waiting for approval** | A proposal waits in the review inbox |
| **Waiting for the AI** | The email was handed to the AI and its answer has not arrived |
| **Applied**, **Dismissed**, **Expired** | What became of its proposal |
| **Waiting for its repayment** | A purchase email waiting for the repayment that pays for it (see [Linked Profiles](#linked-profiles-buy-now-pay-later)) |
| **Ignored**, **Skipped** | Ignored by you or by its profile; skipped because it was too large or could not be decoded |

Above the list:

- **Search emails** by subject, sender or content (**Search in**), and by **From date** and **To date**.
- **Filter by state**, each state with its count (**In review** groups the emails with an open proposal).
- **Sender domain** narrows the list to one sender and its sub-domains.

Each row's actions depend on its state: **Approve** a proposal from here, **Choose transaction** for an email with none, **Prepare a profile with AI** or **Create profile** for a sender without one, **View** the email, and under **More actions**: **Reprocess**, **Recognize with AI**, **Ignore** and delete. A reprocessed email is read again with the profiles as they are now.

**Selecting emails.** Tick emails (or **Select all emails on this list**, then **Select all N matching this filter**) to act on many at once: **Reprocess**, **Restore ignored**, **Approve proposals**, **Ignore** or **Delete**. **Deselect by** takes emails out of a large selection by state, by sender, or by the day they arrived. Deleting a stored email does not touch the mailbox, and a later poll does not fetch it again.

#### An Email's Details

**View** opens the email: its sender, the day it arrived (and the day the shop sent it, for a forwarded email), its **State**, the **Profile** that read it (or **Structured data**), how the transaction was **Matched by**, and the transaction itself. **What the profile read** lists the order number, the items with their categories, and the total. The email can be shown as **HTML** (remote images are not loaded), as **Text**, or as the numbered **Lines** a profile's patterns are matched against. When several transactions fit, the dialog lists them under **Transactions that fit** with **Link to this transaction**.

![An email's details: the Best Buy order read by its profile, matched by amount and payee to the bank transaction, with the items and the categories it proposes](images/email-receipts-email-detail.png)

#### Choosing the Transaction Yourself

For an email with no transaction, **Choose transaction** opens the email with a **Choose the transaction** section: your transactions between **From** and **To** (at first the days around the purchase), with a search by payee, description or amount. Click **Link** on the one the email paid for, or change the dates to look further, and Monize proposes the change for it as if it had found it itself.

![An order email no transaction matched, with the Choose the transaction section listing the transactions around its date, each with Link](images/email-receipts-choose-transaction.png)

#### Recognize With AI

**Recognize with AI** (or **Recognize as a trade with AI** for a brokerage email) hands one email to the AI assistant in the chat, with the transaction it should describe. The assistant's answer is a proposal you approve like any other. It needs an AI provider (see [AI](ai.md)); without one, the request waits in the review inbox for an agent such as an MCP client.

### Profiles

A **profile** tells Monize how to read the order confirmations of one sender: which emails it reads (the sender domains, and optionally words the subject must contain), the patterns that find the total, the items and the order number, the categories the items get, and how the bank transaction is found. Once approved, a profile runs on its own, without the AI.

![The Profiles tab: the wizard's list of sender domains without a profile, and the approved Best Buy profile](images/email-receipts-profiles.png)

The **Profiles** tab lists every profile with its **Status** (**Draft** or **Approved**, **Written by you** or **Drafted by AI**), its **Payee** and its actions: **Edit**, **Approve** (for a draft), **View JSON** and **Delete**. Deleting a profile keeps what it already read. After you approve or change a profile, Monize offers to process the stored emails of its senders again (**Process now**).

#### Creating a Profile With the Wizard

**Create a profile for a domain** lists the senders whose emails no approved profile reads; choose one (or **Create a profile** on the Overview) to start the wizard:

1. **Samples.** Click an email to read it and choose the transaction it paid for, then tick up to five emails to write the profile from. For a broker's emails, tick **These emails are brokerage trade confirmations**: they need no transaction.
2. **Generate.** **Send to AI**: the assistant reads the samples and their transactions and writes a draft profile. Not happy? Write what to change under **Requested Changes** and **Send note to AI**. Without an AI provider in Monize, the request waits in the review inbox for your AI agent, and the wizard says so.
3. **Preview and accept.** The draft is run over the samples and the other emails of the sender, read-only: for each, the transaction you expected, what the draft read, whether they agree, and the outcome. **Accept and process** approves the profile and reads the sender's stored emails with it.

![The profile wizard for IKEA, at its first step: the stored emails from the sender, each to be paired with the transaction it paid for](images/email-receipts-profile-wizard.png)

**Prepare a profile with AI** on the Emails tab does the same from emails you select there.

#### Writing or Editing a Profile

**Create a new profile manually**, or **Edit** on a profile, opens the editor:

- **Which emails it reads**: the **Name**, the **Payee** the transactions get, the **Sender domains** (a sub-domain of a listed domain also matches) and **Subject contains**.
- **Profile kind**: an order confirmation, or a brokerage trade confirmation (see [Trade Confirmations](#trade-confirmations)). **Matching emails** can also make a profile **ignore** or **delete** every email of a sender you never want to deal with.
- **Patterns**: **Order number patterns**, **Total patterns**, **Shipping**, **Discount** and **Fees patterns**, and the **Line items** (where the items start and stop, and the **Item patterns**). Each pattern is matched against one whole line of the email, ignoring case; `*` stands for any text and a name in braces, such as `{amount}`, captures a value. A profile can read the email's text or the lines of its HTML part (**Lines source**).
- **Categories**: a **Default category** for items no rule covers, the **Shipping category** and the **Fees category**, and rules that give a category to items whose name matches.
- **Matching**: the **Strategies, in the order tried** (order number, reference, amount and payee, amount and date), where to look for the order number or reference, the **Days before the purchase** and **Days after the purchase** a transaction may be dated, and the **Amount tolerance**.
- **Proposal**: a tag to add to the transactions the profile splits, and whether the AI may choose the category of items no rule matches.

**Form** and **JSON** at the top switch between the form and the profile's JSON definition (a definition that uses something the form cannot show opens as JSON). The test panel runs the profile, as it is in the editor, over a stored email you choose: what it read, line by line, and which transaction it would match.

**Save profile** can be pressed at any time. When something is missing or wrong (no name, no sender domain, an entry that is not a domain name, too many subject words, JSON that does not parse), the editor lists it above the buttons, outlines each field in red and moves to the first one; click an entry in the list to go to its field. Each one clears as it is fixed. A refusal from the server is shown under the form, and the field it names is outlined too. Closing the editor with unsaved changes (**Cancel**, a click outside it, Escape or Back) asks first: **Discard** them, **Save** them, or **Cancel** to keep editing.

![The profile editor for Best Buy's order confirmations: the sender domain, the patterns for the order number, the total and the items, and the default category](images/email-receipts-profile-editor.png)

#### Linked Profiles (Buy Now, Pay Later)

When a purchase is paid later or in instalments, the shop's itemized email and the bank transaction are linked by a third email from the payment provider. A **purchase profile** stores the shop's email, and a **repayment profile** reads the provider's email and matches the bank transaction. When the repayment arrives, its transaction is split into every item of the purchases it pays, spread proportionally over the instalments; a purchase email that arrives later updates the proposal. Linked proposals always wait for your approval. To draft both profiles, select up to five emails from each sender together on the Emails tab and choose **Prepare a profile with AI**.

#### Trade Confirmations

A **trade profile** reads a broker's "order filled" email and proposes the investment transaction it reports: a buy, a sell, a cash dividend or a reinvested dividend, with the symbol, the number of shares, the total or price, the commission, the date and the account. Accounts the broker prints alike (a CAD and a USD account) are told apart by currency. A trade already in your ledger is not proposed again, and one that pays a scheduled investment transaction posts that occurrence. A trade is applied without asking only when **Apply proposals automatically** is on and the price agrees with the shares and the total.

### Reviewing and Approving Proposals

Every proposal waits in the **AI review inbox** (**AI > AI Review Inbox**, or **Review the proposals** on the Overview); the **Email receipts** filter shows only these. Each request names the email it came from (**View email receipts** opens it) and the transaction it would change. The receipt's detail shows the matched transaction as it is now beside what it will be if you approve, with **No change** against anything the proposal leaves alone, and its **Apply this transaction edit?** card lists the result: the account, amount, date and payee, the split lines with their categories, the new description (the old one followed by the profile's name and the items) and the order number as **Ref #**. A proposal on a reconciled transaction says so.

- **Approve** rewrites the transaction as shown. **Approve** on the Emails tab does the same.
- **Dismiss** leaves the transaction as it is.
- **Approve selected** and **Approve all shown** apply several proposals at once; each is checked against its transaction as it is now, and one that no longer fits is skipped and reported.

Proposals that nobody approves expire after 30 days.

![The AI review inbox filtered to email receipts: the Best Buy proposal splits the purchase into the headphones and the case, with Dismiss and Approve](images/email-receipts-review-inbox.png)

The **Email receipts** row of [Settings > Notifications](settings-and-security.md#notifications) tells you when emails need a profile or a fix, and the **AI review proposals** row when proposals are waiting or about to expire.

### Importing Archived Emails

The **Mailbox** tab's **Import archived emails** reads exported emails: `.eml`, `.mbox`, `.msg` or `.zip` files, several at once. A file keeps the shop's own sender and purchase date, unlike an email forwarded later, so it is the way to read old order confirmations. **How to export emails from your provider** explains how to get them out of Gmail (Google Takeout for a label, or one email at a time), Outlook, Apple Mail and other providers (Thunderbird with ImportExportTools NG). A Google Takeout `.zip` can be uploaded as it is. No mail server needs to be connected; the import stores each email once (importing the same file again adds nothing) and processes them straight away.

![The Import archived emails card with its guide to exporting emails from Gmail, Outlook, Apple Mail and other providers](images/email-receipts-import.png)

### Importing PayPal and Amazon Exports

A card or bank line often says only `PAYPAL *APPLE SERVICES` or `AMAZON AU`. In **Import Transactions**, choose **PayPal or Amazon**. The **Import PayPal and Amazon exports** card reads what was bought from a PayPal activity download or an Amazon file, both as `.csv` files. An Amazon file can be the order history Amazon provides, or the export from the Amazon Chrome Plugin, [Order History Exporter](https://chromewebstore.google.com/detail/order-history-exporter-fo/fipfbjgikgcggcebnefmamgemoehfgof) for Chrome; Monize recognises which by its columns. Choose **PayPal** or **Amazon**, choose the file, then choose **Import**. **How to download the export** explains where to get each file.

![The Import PayPal and Amazon exports card in Import Transactions](images/email-receipts-paypal-amazon.png)

Purchases from these files are reviewed on the same tab, under **Purchases to review**, not on the Email Receipts **Emails** tab. The search box and date range above the list work as they do there. View, approve, unmatch, choose a transaction for, ignore or delete them there. **Unmatch** takes a purchase off the transaction it was matched to, without changing the transaction; it is not matched again by itself. A purchase leaves the list once it is applied; it is still stored, so uploading the same file again does not bring it back.

When one Amazon order was paid by more than one transaction, choose **Split** on it, tick the items one transaction paid, and split. Each part is matched and approved on its own, and you can split a part again. Lines held by another part of the same order show greyed out, with the transaction they are on. **Merge** rejoins the parts that have not been applied. A line with a quantity above one moves as a whole.

Each purchase becomes a receipt in the **Emails** list and goes through the same review as an email:

- It is matched to a transaction of exactly the same amount, dated up to 3 days before or after the purchase. Where several fit, the nearest date is proposed and the others are shown; where two are equally near, you choose.
- A PayPal payment is matched on the amount that reached your bank or card. A payment in another currency is matched on the converted amount the file gives; if the file gives none, the receipt is listed with that reason, and you can link it to its transaction yourself.
- An Amazon order is split into one line per item. Tax, shipping and discounts are shared across the items in proportion to their prices, so the lines add up to exactly what the card was charged. In Amazon's order history, each shipment is counted once, at its subtotal plus tax and shipping, less discounts; a cancelled line is ignored. Choose a category for each line before you approve it.
- A PayPal refund, an Amazon order with nothing charged (a gift card paid it) and an order with no item rows are listed with the reason and never change a transaction.
- Nothing is applied until you approve it, even with automatic approval on. A purchase with no matching transaction is listed as unmatched; no transaction is created.

Importing the same file again adds nothing: each purchase is stored once, keyed on its PayPal transaction ID or Amazon order ID. Names and addresses in the files are not read or stored. No mailbox needs to be set up for this or for the email import.

---

## Choosing How to Connect

Use the manual IMAP form: [Gmail with an app password](#gmail-with-an-app-password), or [any other IMAP server](#any-other-imap-server). **Connect with Google** and **Connect with Microsoft** are not available in Monize for Windows, because they need server settings.

## Gmail with an App Password

An app password is a 16-character passcode that lets one app sign in to your Google account without your real password. It is the simplest way to connect a personal Gmail account.

### 1. Create the app password in Google

1. Turn on **2-Step Verification** for the Google account if it is not already on (Google Account > Security). App passwords exist only on accounts with 2-Step Verification.
2. Open [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords), give the password a name such as `Monize receipts` and click **Create**.
3. Copy the 16 characters shown. Google shows them once; spaces are ignored.

> **Advanced Protection:** app passwords are not available on an account enrolled in Google's [Advanced Protection Program](https://landing.google.com/advancedprotection/), and enrolling later revokes any app password already created, so a mailbox saved with one stops working. Use a separate Gmail account for receipts instead.

If the page says app passwords are not available, the account is a Workspace account, is in Advanced Protection, or uses security keys only. Those accounts cannot be connected; [upload the emails](#importing-archived-emails) instead.

### 2. Enter the mailbox in Monize

1. Go to **Tools > Email Receipts** and open the **Mailbox** tab.
2. In the manual form, fill in:

| Field | Value |
|-------|-------|
| **IMAP server** | `imap.gmail.com` |
| **Port** | `993` |
| **Connection security** | **TLS (usually port 993)** |
| **User name** | the full Gmail address |
| **Password** | the 16-character app password |
| **Folder** | `INBOX`, or the label you dedicated to receipts (a nested label is `Parent/Child`) |

3. Click **Test connection**. Monize logs in and reports *"The connection works. The folder holds N messages."* or the error the server returned.
4. Click **Save mailbox**.

Once saved, the password is never shown again. Editing the mailbox with the password left blank keeps the stored one.

---

## Any Other IMAP Server

The manual form takes any IMAP server: host, port, **TLS** (usually 993) or **STARTTLS** (usually 143), user name and password. Most providers require an **app password** rather than the account password. The server's certificate is always verified; there is no "accept any certificate" switch.

Two rules apply to the host:

- **Private addresses.** A host that is a private, loopback or link-local address (`localhost`, `192.168.x.x`, a container name, `.local`, `.internal`) can be used only by an **administrator**. The check runs when the mailbox is saved and again on every connection.
- **How much one poll reads.** A poll reads up to 50 messages; the rest wait for the next one. The largest message downloaded is 2,000,000 bytes; a larger one is recorded as skipped and never fetched.

---

## Mailbox Settings

The **Mailbox** tab holds the connection and these settings. They are the same for a password mailbox and a connected one.

![The Mailbox tab of a password mailbox: the dedicated-mailbox warning, the poll status, then the IMAP server, port, security, user name, folder and AI mode](images/email-receipts-mailbox.png)

| Setting | What it does |
|---------|--------------|
| **Folder** | The folder to read. It is opened read-only. Changing it starts reading the new folder from the beginning. |
| **AI mode** | **Off**: the poll never calls the AI for receipts. **On demand**: the poll never calls the AI, but you can ask the assistant yourself with **Recognize with AI** or **Prepare a profile with AI**. **Automatic**: the poll asks the AI about a matched receipt that no approved profile could read completely, and drafts a profile for a sender that has none. Every AI answer is a proposal you approve. |
| **Apply proposals automatically** | Off by default. A proposal whose item categories the AI chose always waits for your approval. A proposal is applied without asking only when an approved profile read the whole email, the transaction was found by an order number or reference, or by exact amount and payee with a single candidate, and the proposal adds up to the cent. A trade confirmation is booked without asking only when its approved trade profile read the whole trade, the price agrees with the shares and the total, and your ledger does not already hold the trade. Everything else waits for your approval. |

Approving what an email profile proposed uses no AI, so it never counts toward the daily limit of AI-proposed changes and is never refused by it.

The status block shows the **Last poll**, the **Last successful poll** and the **Last error**, and offers **Poll now** and **Delete mailbox**. **Poll now** reports how many emails it saved, skipped and processed, with *View the saved emails*. Deleting the mailbox removes the settings and every stored email from Monize; the emails in the mailbox itself are not touched.

---

## Troubleshooting

| Message | What it means |
|---------|---------------|
| *"The stored sign-in cannot be read on this server. Connect the mailbox again in the mailbox settings."* | The password was stored on a different installation, typically after a restore onto another PC. Enter it again. |
| Test connection: *"Application-specific password required"* or *"Invalid credentials"* | The account password was used instead of an app password, or the account cannot have one (Workspace, Advanced Protection, security keys only). Create an app password. |
| *"This mail server address is a private or local network address..."* | A non-administrator entered a private host. Only an administrator can use one. |
| Connected, but the folder reads 0 messages | The **Folder** does not match: Gmail labels are case-sensitive, and a nested label is `Parent/Child`. **Test connection** on the manual form reports the count; on a connected mailbox use **Poll now**. |

---

## Related

- [Settings and Security](settings-and-security.md) -- the Settings page, the Email Receipts card and the notification settings
- [AI](ai.md) -- the AI providers the **AI mode** setting can use, and the AI review inbox
- [Tags](tags.md#tags-and-rules) -- rules, which can also send a transaction for an AI review
