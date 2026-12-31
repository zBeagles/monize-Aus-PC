# Default categories

The default catalog is `backend/src/categories/default-categories.ts` (with the
country overlays beside it). A category that is one of its entries is marked in
`categories.default_key`, and is **hidden, never deleted** (`is_hidden`).

## Marking and adding

At each start the backend runs `syncDefaultCategories`
(`backend/src/categories/default-category-sync.ts`) for every person who has at
least one category of their own:

1. A category that already carries a `default_key` keeps it, whatever it is now
   called or wherever it was moved.
2. Otherwise an entry adopts the unmarked category of its name (any English
   spelling) under its own parent. Failing that, a parent entry adopts the
   category holding at least two, and half, of its default subcategories, and an
   entry whose name the catalog uses once adopts that name elsewhere, when
   exactly one such category exists.
3. A generic entry still missing is created, with the catalog's tax settings.
   An adopted category keeps the person's settings. Under a hidden parent the
   new subcategory is hidden too; under a parent of another type none is added.

A default renamed before it was ever marked, and not recognised by its
subcategories, cannot be told apart, so the original name is added beside it.
Country-overlay entries are adopted, never added.
A key listed in `RETIRED_DEFAULT_KEYS` is cleared, so a category from a
dropped entry can be deleted again. The same runs after a backup
restore and after an import. A person with no category is left for "Import default categories".

## Automatic sign

The defaults in `DEFAULT_AUTO_SIGN_OFF_KEYS` are created with Automatic sign off; their subcategories inherit it. A category the sync adopts keeps its setting. Books that already had them were changed once by a migration, only where the setting was unset.

## Hiding

`POST /categories/:id/hide` hides any category but a system one, with its
subcategories. It sets `is_hidden` and nothing else: rows, budgets, rules,
payee defaults and reports keep using the category. `DELETE` on a default is
refused. A hidden category:

- is left out of `GET /categories` unless `includeHidden=true` (the web app asks
  for it) and out of the lists offered to a picker or an AI chooser;
- is still accepted by every write (`category-fit.ts`), and is named wherever
  an existing row or report uses it;
- is flagged `hidden` on a picker option, which lists it only while selected;
- cannot be edited or given a subcategory until unhidden
  (`POST /categories/:id/unhide`, which also unhides subcategories and parents);
- stays hidden when an import files a row under its name.

Undoing a hide unhides; undoing the creation of a category that has since become
a default hides it. Undoing an older deletion of a category whose name a default
has since taken brings that default back and moves the rows onto it.

Reset and restore still remove every category.

## Moved defaults

`MOVED_DEFAULTS` (`backend/src/categories/default-category-moves.ts`) lists each default the catalog has moved under another parent. The sync moves the existing row before planning, so its id and everything filed under it stay. A row under its old default name takes the new one; a renamed row keeps its name. A hidden new parent is shown again for a visible child. A row whose new place is taken (same name, another type, or the new entry already held) is released as the owner's own category. Restored backups carrying old keys go through the same path.
