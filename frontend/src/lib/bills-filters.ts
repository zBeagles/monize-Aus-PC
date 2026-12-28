import { ScheduledTransaction } from '@/types/scheduled-transaction';
import { type CategoryTypeSource, isIncomeCategory } from '@/lib/category-type';
import { bareCategoryFilterId, CATEGORY_ONLY_PREFIX } from '@/lib/categoryUtils';
import type { Category } from '@/types/category';
import { Payee } from '@/types/payee';
import { Account } from '@/types/account';

/** Which kind of schedule the list shows: every one, bills only, or deposits only. */
export type BillsTypeFilter = 'all' | 'bills' | 'deposits';

export interface BillsFilterState {
  nameSearch: string;
  selectedPayeeIds: string[];
  selectedAccountIds: string[];
  selectedCategoryIds: string[];
}

export const EMPTY_BILLS_FILTER_STATE: BillsFilterState = {
  nameSearch: '',
  selectedPayeeIds: [],
  selectedAccountIds: [],
  selectedCategoryIds: [],
};

/** Minimal payee shape needed to populate the filter dropdown. */
export type BillsPayeeOption = Pick<Payee, 'id' | 'name'>;

/**
 * Build the distinct list of payees referenced by a set of scheduled
 * transactions, sorted alphabetically. Used to populate the payee filter
 * dropdown without an extra API call.
 */
export function derivePayeesFromScheduledTransactions(
  transactions: ScheduledTransaction[],
): BillsPayeeOption[] {
  const byId = new Map<string, BillsPayeeOption>();
  transactions.forEach((t) => {
    if (!t.payeeId || byId.has(t.payeeId)) return;
    const name = t.payeeName || t.payee?.name || 'Unknown payee';
    byId.set(t.payeeId, { id: t.payeeId, name });
  });
  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/** A category and everything under it, as the server expands a parent id. */
function withSubCategories(id: string, categories: readonly Category[]): string[] {
  return [
    id,
    ...categories
      .filter((c) => c.parentId === id)
      .flatMap((c) => withSubCategories(c.id, categories)),
  ];
}

/**
 * Whether a scheduled transaction matches the selected category filters.
 * Mirrors the Transactions category filter semantics (TransactionSearchUtil):
 * real category IDs match the top-level category or any split; the special
 * "uncategorized" pseudo-ID matches records with no category that are neither
 * transfers nor splits; "transfer" matches transfer records; "income" and
 * "expense" match a record whose category, or any split's category, is of
 * that type. The selected conditions are OR-ed together.
 */
function scheduledTransactionMatchesCategories(
  t: ScheduledTransaction,
  selectedCategoryIds: string[],
  categories: readonly Category[],
): boolean {
  const realIds: string[] = [];
  let wantUncategorized = false;
  let wantTransfer = false;
  const wantTypes: boolean[] = [];
  for (const id of selectedCategoryIds) {
    if (id === 'uncategorized') wantUncategorized = true;
    else if (id === 'transfer') wantTransfer = true;
    else if (id === 'income') wantTypes.push(true);
    else if (id === 'expense') wantTypes.push(false);
    else if (id.startsWith(CATEGORY_ONLY_PREFIX)) realIds.push(bareCategoryFilterId(id));
    else realIds.push(...withSubCategories(id, categories));
  }

  if (realIds.length > 0) {
    const topMatch = !!t.categoryId && realIds.includes(t.categoryId);
    const splitMatch = (t.splits || []).some(
      (sp) => !!sp.categoryId && realIds.includes(sp.categoryId),
    );
    if (topMatch || splitMatch) return true;
  }
  if (wantTypes.length > 0) {
    const hasWantedType = (c: CategoryTypeSource | null | undefined) =>
      c ? wantTypes.includes(isIncomeCategory(c)) : false;
    if (
      hasWantedType(t.category) ||
      (t.splits || []).some((sp) => hasWantedType(sp.category))
    ) {
      return true;
    }
  }
  if (wantUncategorized && t.categoryId == null && !t.isTransfer && !t.isSplit) {
    return true;
  }
  if (wantTransfer && t.isTransfer) {
    return true;
  }
  return false;
}

/**
 * Apply the Bills & Deposits filters (name, payee, account, category) to a
 * list of scheduled transactions. Filtering is client-side and immutable.
 */
export function filterScheduledTransactions(
  transactions: ScheduledTransaction[],
  filters: BillsFilterState,
  categories: readonly Category[] = [],
): ScheduledTransaction[] {
  const name = filters.nameSearch.trim().toLowerCase();

  return transactions.filter((t) => {
    if (name && !(t.name || '').toLowerCase().includes(name)) {
      return false;
    }

    if (
      filters.selectedAccountIds.length > 0 &&
      !filters.selectedAccountIds.includes(t.accountId)
    ) {
      return false;
    }

    if (filters.selectedPayeeIds.length > 0) {
      if (!t.payeeId || !filters.selectedPayeeIds.includes(t.payeeId)) {
        return false;
      }
    }

    if (
      filters.selectedCategoryIds.length > 0 &&
      !scheduledTransactionMatchesCategories(t, filters.selectedCategoryIds, categories)
    ) {
      return false;
    }

    return true;
  });
}

/**
 * The subset of accounts that are actually referenced by the given scheduled
 * transactions, sorted alphabetically. Keeps the Accounts filter dropdown
 * scoped to accounts used in Bills & Deposits.
 */
export function deriveAccountsFromScheduledTransactions(
  transactions: ScheduledTransaction[],
  accounts: Account[],
): Account[] {
  const usedIds = new Set(transactions.map((t) => t.accountId));
  return accounts
    .filter((a) => usedIds.has(a.id))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What each Bills & Deposits picker can still offer: each list comes from the
 * schedules matching every filter but its own. `scheduled` is already narrowed
 * by the Bills / Deposits choice.
 */
export function billsFilterFacets(
  scheduled: ScheduledTransaction[],
  filters: BillsFilterState,
  categories: readonly Category[] = [],
) {
  const without = (key: keyof BillsFilterState) =>
    filterScheduledTransactions(scheduled, { ...filters, [key]: [] }, categories);
  const forCategories = without('selectedCategoryIds');
  return {
    accountIds: without('selectedAccountIds').map((t) => t.accountId),
    payeeIds: without('selectedPayeeIds').flatMap((t) => (t.payeeId ? [t.payeeId] : [])),
    categoryIds: forCategories.flatMap((t) =>
      [t.categoryId, ...(t.splits ?? []).map((split) => split.categoryId)].filter(
        (id): id is string => !!id,
      ),
    ),
    uncategorized: forCategories.some(
      (t) => t.categoryId == null && !t.isTransfer && !t.isSplit,
    ),
    transfer: forCategories.some((t) => t.isTransfer),
  };
}

export function countActiveBillsFilters(filters: BillsFilterState): number {
  let count = 0;
  if (filters.nameSearch.trim()) count++;
  if (filters.selectedPayeeIds.length > 0) count++;
  if (filters.selectedAccountIds.length > 0) count++;
  if (filters.selectedCategoryIds.length > 0) count++;
  return count;
}
