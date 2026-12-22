import { transactionsApi, type TransactionsRegisterFilterParams } from '@/lib/transactions';
import { TransactionStatus } from '@/types/transaction';

/** The statuses a row still waiting to be reconciled can hold. */
const OUTSTANDING_STATUSES = [TransactionStatus.UNRECONCILED, TransactionStatus.CLEARED];

/**
 * The id of the oldest row not yet reconciled that the register lists under its
 * filters and date range, or `null` when it lists none.
 *
 * The page then asks the server for that row's page (`targetTransactionId`), so
 * nothing is filtered out of the register. A status filter already in force is
 * narrowed, never widened: the row must be one the register is showing.
 */
export async function oldestUnreconciledRegisterRow(
  filters: Omit<TransactionsRegisterFilterParams, 'sortBy' | 'sortDirection'>,
): Promise<string | null> {
  const statuses = OUTSTANDING_STATUSES.filter(
    (status) => !filters.statuses?.length || filters.statuses.includes(status),
  );
  if (statuses.length === 0) return null;
  const response = await transactionsApi.getAll({
    ...filters,
    statuses,
    sortBy: 'date',
    sortDirection: 'asc',
    page: 1,
    limit: 1,
  });
  return response.data[0]?.id ?? null;
}
