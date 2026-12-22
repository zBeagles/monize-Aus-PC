import { useEffect, useMemo, useState } from 'react';
import type { BalanceForecastState } from '@/components/accounts/shared/balance-forecast-state';
import { createLogger } from '@/lib/logger';
import {
  registerNarrowed,
  scheduledOccurrencesOnPage,
  toScheduledRegisterRow,
  type ScheduledRegisterRow,
} from '@/lib/scheduled-register-rows';
import { isSortedByDate, type TransactionSort } from '@/lib/transaction-sort';
import { transactionsApi } from '@/lib/transactions';
import type { Account } from '@/types/account';
import type { Category } from '@/types/category';
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import type { PaginationInfo, Transaction } from '@/types/transaction';

const logger = createLogger('ScheduledRegisterRows');

interface Options {
  /** The forecast the chart is drawing, or `null` when it draws none. */
  forecast: BalanceForecastState | null;
  account: Account | null;
  /** The register request's own filters. */
  filters: Parameters<typeof transactionsApi.getAll>[0] & object;
  startDate: string;
  endDate: string;
  sort: TransactionSort;
  pagination: PaginationInfo | null;
  transactions: Transaction[];
  schedules: ScheduledTransaction[];
  categories: Category[];
}

/**
 * The forecast's occurrences as this register page lists them: only for the
 * account's plain ledger in date order, since a narrowed or re-sorted page is
 * not a ledger a projection describes.
 */
export function useScheduledRegisterRows({
  forecast,
  account,
  filters,
  startDate,
  endDate,
  sort,
  pagination,
  transactions,
  schedules,
  categories,
}: Options) {
  const listable = !registerNarrowed(filters as Record<string, unknown>) && isSortedByDate(sort);
  const occurrences = useMemo(
    () => (forecast && account && listable ? forecast.occurrences : []),
    [forecast, account, listable],
  );

  // Where the next page begins decides which occurrences this page lists: one
  // row read at its first offset. `null` past the last page.
  const page = pagination?.page ?? 1;
  const limit = pagination?.limit ?? 0;
  const hasNextPage = occurrences.length > 0 && !!pagination && page < pagination.totalPages;
  const probeKey = hasNextPage
    ? JSON.stringify([filters, startDate, endDate, sort, page, limit])
    : null;
  const [probe, setProbe] = useState<{ key: string; date: string | null | undefined } | null>(null);
  useEffect(() => {
    if (probeKey === null) return;
    let cancelled = false;
    transactionsApi
      .getAll({
        ...filters,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page: page * limit + 1,
        limit: 1,
        sortBy: sort.field,
        sortDirection: sort.direction,
      })
      .then((next) => {
        if (!cancelled) setProbe({ key: probeKey, date: next.data[0]?.transactionDate ?? null });
      })
      .catch((error) => {
        logger.error('Failed to read where the next register page begins:', error);
        if (!cancelled) setProbe({ key: probeKey, date: undefined });
      });
    return () => {
      cancelled = true;
    };
  }, [probeKey]); // eslint-disable-line react-hooks/exhaustive-deps -- the key holds every input
  const nextPageFirstDate =
    probeKey === null ? null : probe?.key === probeKey ? probe.date : undefined;

  const scheduledRows = useMemo<ScheduledRegisterRow[]>(() => {
    if (occurrences.length === 0 || !account) return [];
    const schedulesById = new Map(schedules.map((st) => [st.id, st]));
    const categoryById = new Map(categories.map((category) => [category.id, category]));
    return (
      scheduledOccurrencesOnPage(
        occurrences,
        transactions,
        sort.direction,
        page <= 1,
        nextPageFirstDate,
        startDate,
        endDate,
      )
        // In time order by the day each falls on; the forecast's own order is
        // by the day it was applied, which moves an overdue one to tomorrow.
        .sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate))
        .map((occurrence) =>
          toScheduledRegisterRow(
            occurrence,
            schedulesById.get(occurrence.scheduledTransactionId) ?? null,
            account,
            categoryById,
          ),
        )
    );
  }, [occurrences, account, schedules, categories, transactions, sort.direction, page, nextPageFirstDate, startDate, endDate]);

  const [target, setScheduledRowTarget] = useState<ScheduledRegisterRow | null>(null);
  // The open row with its schedule read from the current list, so a retried
  // list reaches a dialog that opened while it was missing.
  const scheduledRowTarget = useMemo(() => {
    if (!target || target.schedule) return target;
    const schedule = schedules.find((st) => st.id === target.occurrence.scheduledTransactionId);
    return schedule ? { ...target, schedule } : target;
  }, [target, schedules]);

  return {
    scheduledRows,
    scheduledOccurrences: occurrences,
    scheduledRowTarget,
    setScheduledRowTarget,
  };
}
