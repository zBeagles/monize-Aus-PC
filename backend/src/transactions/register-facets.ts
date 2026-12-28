import { SelectQueryBuilder } from "typeorm";
import { Transaction } from "./entities/transaction.entity";

/**
 * The values the register's pickers can still offer. Each list is taken from
 * the rows matching every filter except the one the list feeds, so a picker
 * narrows to what the other filters leave and still takes a second selection.
 */
export interface RegisterFilterFacets {
  accountIds: string[];
  payeeIds: string[];
  /** Ids on the rows and their split lines, not the ancestors above them. */
  categoryIds: string[];
  uncategorized: boolean;
  transfer: boolean;
  tagIds: string[];
  /** Tags of the rows without the KEY:VALUE filter, for its key list. */
  tagKeyTagIds: string[];
  statuses: string[];
  originalCurrencyCodes: string[];
}

export const EMPTY_REGISTER_FACETS: RegisterFilterFacets = {
  accountIds: [],
  payeeIds: [],
  categoryIds: [],
  uncategorized: false,
  transfer: false,
  tagIds: [],
  tagKeyTagIds: [],
  statuses: [],
  originalCurrencyCodes: [],
};

/** The distinct non-null values of one column over a listing query's rows. */
export async function distinctValues(
  query: SelectQueryBuilder<Transaction>,
  column: string,
): Promise<string[]> {
  const rows = await query
    .select(column, "value")
    .distinct(true)
    .orderBy()
    .getRawMany<{ value: string | null }>();
  return rows
    .map((row) => row.value)
    .filter((value): value is string => value !== null);
}
