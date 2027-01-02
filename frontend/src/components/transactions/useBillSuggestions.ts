import { useEffect, useRef, useState } from 'react';
import { scheduledTransactionsApi } from '@/lib/scheduled-transactions';
import type { ScheduledSuggestions } from '@/types/scheduled-transaction';
import { TransactionStatus, type Transaction } from '@/types/transaction';

const NONE: ScheduledSuggestions = {};

/** The bill or deposit each plain row on the page lines up with, if any. */
export function useBillSuggestions(
  transactions: Transaction[],
  enabled: boolean,
): ScheduledSuggestions {
  const [found, setFound] = useState<ScheduledSuggestions>(NONE);
  const showing = useRef(false);
  useEffect(() => {
    let stale = false;
    const ids = transactions
      .filter(
        (tx) =>
          !tx.isTransfer &&
          !tx.isSplit &&
          !tx.linkedInvestmentTransactionId &&
          tx.status !== TransactionStatus.VOID,
      )
      .map((tx) => tx.id)
      // Scheduled preview rows carry ids that are not transaction ids.
      .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
      .slice(0, 500);
    // Nothing to ask, or nothing found before and now: no state update.
    const apply = (next: ScheduledSuggestions) => {
      if (stale || (!showing.current && Object.keys(next).length === 0)) return;
      showing.current = Object.keys(next).length > 0;
      setFound(next);
    };
    Promise.resolve(
      enabled && ids.length > 0 ? scheduledTransactionsApi.suggestMatches(ids) : NONE,
    )
      .then((next) => apply(next ?? NONE))
      // A suggestion only: without it the register still works.
      .catch(() => apply(NONE));
    return () => {
      stale = true;
    };
  }, [transactions, enabled]);
  return found;
}
