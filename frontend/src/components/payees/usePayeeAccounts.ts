import { useEffect, useState } from 'react';
import { accountsApi } from '@/lib/accounts';
import { createLogger } from '@/lib/logger';
import type { Account } from '@/types/account';

const logger = createLogger('PayeeAccounts');

/**
 * The accounts a payee's default destination is picked from and named by.
 * Loads only when `enabled`; the request is shared and cached by `accountsApi`.
 */
export function usePayeeAccounts(enabled: boolean): Account[] {
  const [accounts, setAccounts] = useState<Account[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    Promise.resolve(accountsApi.getAll(true))
      .then((loaded) => {
        if (live) setAccounts(loaded ?? []);
      })
      .catch((error) => logger.error('Failed to load accounts', error));
    return () => {
      live = false;
    };
  }, [enabled]);
  return accounts;
}
