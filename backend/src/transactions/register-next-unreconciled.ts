import { TransactionStatus } from "./entities/transaction.entity";

/** One row of the register's ordered listing; joins may repeat a row. */
export interface RegisterStatusRow {
  id: string;
  status: TransactionStatus | null;
}

export interface NextUnreconciled {
  transactionId: string | null;
  /** The page of the listing that holds it, 1-indexed. */
  page: number | null;
  /** True when nothing was left further down and the search started again at the top. */
  wrapped: boolean;
}

const OUTSTANDING: ReadonlySet<TransactionStatus> = new Set([
  TransactionStatus.UNRECONCILED,
  TransactionStatus.CLEARED,
]);

/**
 * The next row still to be reconciled, reading down the register in the order
 * it is listed. It starts below `afterTransactionId` when the listing holds
 * that row, otherwise at the top of page `fromPage`.
 */
export function pickNextUnreconciled(
  rows: readonly RegisterStatusRow[],
  options: {
    afterTransactionId?: string;
    fromPage: number;
    limit: number;
  },
): NextUnreconciled {
  const listed = [...new Map(rows.map((row) => [row.id, row])).values()];
  const after = listed.findIndex(
    (row) => row.id === options.afterTransactionId,
  );
  const start = after >= 0 ? after + 1 : (options.fromPage - 1) * options.limit;
  const isOutstanding = (row: RegisterStatusRow) =>
    row.status !== null && OUTSTANDING.has(row.status);

  let index = listed.findIndex((row, i) => i >= start && isOutstanding(row));
  const wrapped = index < 0;
  if (wrapped) index = listed.findIndex(isOutstanding);
  if (index < 0) return { transactionId: null, page: null, wrapped: false };

  return {
    transactionId: listed[index].id,
    page: Math.floor(index / options.limit) + 1,
    wrapped,
  };
}
