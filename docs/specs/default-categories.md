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
   spelling) under its own parent. A subcategory whose name the catalog uses
   once also adopts that name elsewhere, when exactly one such category exists.
3. A generic entry still missing is created, with the catalog's tax settings.
   An adopted category keeps the person's settings.

A default renamed before it was ever marked cannot be recognised, so the
original name is added beside it. Country-overlay entries are adopted, never
added. A person with no category is left for "Import default categories".

## Hiding

`DELETE /categories/:id` on a default hides it. The checks and effects are those
of a delete: rows are moved or left uncategorized as asked, any other reference
refuses it, and preferences that a delete clears are cleared. A hidden category:

- is left out of every list except `GET /categories?includeHidden=true`, which
  the Categories page shows greyed;
- is refused wherever a category is chosen (`category-fit.ts`);
- cannot be edited or given a subcategory until unhidden
  (`POST /categories/:id/unhide`);
- is unhidden when an import files a row under its name.

Undoing a hide unhides; undoing the creation of a category that has since become
a default hides it.

Reset and restore still remove every category.
