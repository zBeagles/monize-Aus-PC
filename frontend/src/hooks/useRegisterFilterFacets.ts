'use client';

import { useEffect, useRef, useState } from 'react';
import { transactionsApi, type TransactionsRegisterFilterParams } from '@/lib/transactions';
import type { RegisterFilterFacets } from '@/lib/filter-facets';
import { createLogger } from '@/lib/logger';

const logger = createLogger('RegisterFilterFacets');

/**
 * What the register's pickers can still offer under the applied filters, or
 * `null` when nothing is filtered or the answer is not in: the pickers then
 * offer everything, since a lookup that failed is not an empty ledger.
 *
 * `refreshKey` changes after each register load, so a write that adds or
 * removes a value is picked up.
 */
export function useRegisterFilterFacets(
  params: TransactionsRegisterFilterParams,
  enabled: boolean,
  refreshKey: number,
): RegisterFilterFacets | null {
  const [answer, setAnswer] = useState<{ key: string; facets: RegisterFilterFacets } | null>(
    null,
  );
  const paramsRef = useRef(params);
  const latestRef = useRef(0);
  const key = JSON.stringify(params);

  useEffect(() => {
    paramsRef.current = params;
  });

  useEffect(() => {
    const seq = ++latestRef.current;
    if (!enabled) return;
    const timer = setTimeout(() => {
      transactionsApi
        .getFilterFacets(paramsRef.current)
        .then((next) => {
          if (latestRef.current === seq) setAnswer({ key, facets: next });
        })
        .catch((error) => {
          logger.error('Failed to load filter facets:', error);
          if (latestRef.current === seq) setAnswer(null);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [key, enabled, refreshKey]);

  // An answer to other filters is not an answer to these.
  return enabled && answer?.key === key ? answer.facets : null;
}
