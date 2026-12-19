# Household members

Status: implemented. Code: `backend/src/household-members/`, `accounts.household_member_id`, migration `database/migrations/20261219002359_household_members.sql`. GitHub issue #119.

## 1. What it is for

One login often keeps a whole household's money, typically a couple. Some figures are set per person by law, not per household: each person has their own superannuation contribution caps and their own income tax. To show those figures per person the app needs to know who each account belongs to.

## 2. The model

- `household_members`: the people, one row each, owned by the login (`user_id`). A member has a `name` (unique per owner, compared case-insensitively by the service; the unique index holds exact duplicates) and a `sort_order` that every list reads (`ORDER BY sort_order, name`).
- `accounts.household_member_id`: the member who owns the account. `NULL` means joint or not assigned. Both halves of an investment pair carry the same member: setting it on either half sets it on the other.
- Deleting a member sets their accounts to `NULL` (`ON DELETE SET NULL`). No ledger row changes.
- A household with no members behaves exactly as before: every page shows one combined view.

The member is a property of the account, not of the transaction. A transaction belongs to the person who owns its account.

`shared_people` is a different thing: the people a login splits shared expenses with. It is not reused.

## 3. How pages use it

- **Superannuation** (`docs/specs/superannuation.md` section 5a): a fund belongs to its account's member; caps and contributions are summed per member and each member's caps are shown separately. Funds with no member are shown as "Not assigned" and never added to anyone's cap.
- **Tax summary**: a person picker (Everyone, or one person). One person's view takes their own accounts plus an equal share of joint (`NULL`) accounts, and says so.

## 4. API

`GET|POST /household-members`, `PATCH|DELETE /household-members/:id`. Owner-only. `householdMemberId` is accepted on account create and update; the member's ownership is checked inside the writing transaction (`assertHouseholdMemberOwned`), and only when the value differs from the stored row.

## 5. Backups

`household_members` is exported before `accounts` and restored before it (`RESTORE_PLAN`). A backup written before this table existed restores with every account unassigned. The support backup masks `name`.

## 6. Tests

`household-members.service.spec.ts` (order, case-insensitive name clash refused before write, ownership), `accounts.service.spec.ts` (ownership on create and update, pair half kept in step).
