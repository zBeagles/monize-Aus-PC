# Household members

Status: implemented. Code: `backend/src/household-members/`, `accounts.household_member_id`, migration `database/migrations/20261219002359_household_members.sql`. GitHub issue #119.

## 1. What it is for

One login often keeps a whole household's money, typically a couple. Some figures are set per person by law, not per household: each person has their own superannuation contribution caps and their own income tax. To show those figures per person the app needs to know who each account belongs to.

## 2. The model

- `household_members`: the people, one row each, owned by the login (`user_id`). A member has a `name` (unique per owner, compared case-insensitively by the service; the unique index holds exact duplicates) and a `sort_order` that every list reads (`ORDER BY sort_order, name`).
- `accounts.household_member_id`: the member who owns the account. `NULL` means joint or not assigned. Both halves of an investment pair carry the same member: setting it on either half sets it on the other.
- Deleting a member sets their accounts to `NULL` (`ON DELETE SET NULL`). No ledger row changes.
- A household with no members behaves exactly as before: every page shows one combined view.

The member is a property of the account, and (for the Tax Summary only) of a category: `categories.household_member_id` (migration `20261220001531_category_household_member.sql`), nullable, `ON DELETE SET NULL`, checked as the caller's own on create and on an update that changes it. A subcategory with none takes its nearest ancestor's. The Category form offers it once the household has members, and only on a category the Tax Summary counts (not Tax excluded, own or inherited). A joint account cannot say whose salary it received, which is why the category carries a person too (requested by the owner 2026-12-20).

`shared_people` is a different thing: the people a login splits shared expenses with. It is not reused.

## 3. How pages use it

- **Superannuation** (`docs/specs/superannuation.md` section 5a): a fund belongs to its account's member; caps and contributions are summed per member and each member's caps are shown separately. Funds with no member are shown as "Not assigned" and never added to anyone's cap.
- **Tax summary** (`backend/src/built-in-reports/tax-member-share.ts`, `GET /built-in-reports/tax-summary?member=<id>`): a person picker (Everyone, or one person), shown once the household has members. Whose a row is (`taxRowMember`): a row of an `INVESTMENT` account (super funds included) and every investment posting is the account owner's; any other row is the person its category names (own or nearest ancestor), else its account owner's. One person's view takes their rows whole, each row with no person at 1/N where N is the number of members, and nothing of another member's; the share is applied in the row's own currency at `MONEY_SCALE`, before conversion, and another member's rows are dropped before conversion so their rate gaps withhold nothing. The member is checked as the caller's own (`assertHouseholdMemberOwned`) in the read's transaction. The response names the member (`householdMemberId`) and N (`jointSplitBetween`), and the page states the rule. Investment charges and distributions belong to the owner of the investment account that holds the security (`investment_account_id` on the postings fragment), not the account the cash settled in, so a dividend paid into a joint bank account is still its holder's.

## 4. API

`GET|POST /household-members`, `PATCH|DELETE /household-members/:id`. Owner-only. `householdMemberId` is accepted on account create and update; the member's ownership is checked inside the writing transaction (`assertHouseholdMemberOwned`), and only when the value differs from the stored row.

## 5. Backups

`household_members` is exported and restored before `categories` and `accounts`, which both reference it (`RESTORE_PLAN`). A backup written before this table existed restores with every account unassigned. The support backup masks `name`.

## 6. Tests

`household-members.service.spec.ts` (order, case-insensitive name clash refused before write, ownership), `accounts.service.spec.ts` (ownership on create and update, pair half kept in step).
