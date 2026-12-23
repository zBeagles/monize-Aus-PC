import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ApiClient } from './api';
import {
  createAccount,
  createCategory,
  createSplitTransaction,
  createTransaction,
  createTransfer,
  type AccountType,
  type CreatedAccount,
} from './factories';

/**
 * The golden ledger's banking household (backend/test/fixtures/golden-ledger),
 * created through the real endpoints for a screen check. The same data and the
 * same hand-derived answer sheet drive the backend check
 * (backend/test/integration/golden-ledger-banking.integration.spec.ts); nothing
 * here restates a figure.
 */

const FIXTURES = path.resolve(__dirname, '../../backend/test/fixtures/golden-ledger');

export function readGolden<T>(name: string): T {
  return JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8')) as T;
}

interface LedgerAccount {
  key: string;
  name: string;
  type: AccountType;
  currency: string;
  opening: number;
}
interface LedgerCategory {
  key: string;
  name: string;
  type: 'income' | 'expense';
}
export interface LedgerTransaction {
  key: string;
  date: string;
  account: string;
  amount: number;
  category?: string;
  status?: string;
  transferTo?: string;
  splits?: { category: string; amount: number }[];
}
export interface BankingLedger {
  baseCurrency: string;
  accounts: LedgerAccount[];
  categories: LedgerCategory[];
  transactions: LedgerTransaction[];
}

export interface LoadedBanking {
  ledger: BankingLedger;
  accounts: Record<string, CreatedAccount>;
  categoryIds: Record<string, string>;
  transactionIds: Record<string, string>;
}

/** Enter one ledger row the way the sheet states it. */
export async function enterLedgerTransaction(
  api: ApiClient,
  loaded: Pick<LoadedBanking, 'accounts' | 'categoryIds' | 'transactionIds'>,
  currency: string,
  tx: LedgerTransaction,
): Promise<void> {
  const accountId = loaded.accounts[tx.account].id;
  if (tx.transferTo) {
    const made = await createTransfer(api, {
      fromAccountId: accountId,
      toAccountId: loaded.accounts[tx.transferTo].id,
      amount: Math.abs(tx.amount),
      transactionDate: tx.date,
    });
    loaded.transactionIds[tx.key] = made.fromTransaction.id;
    return;
  }
  if (tx.splits) {
    const made = await createSplitTransaction(api, {
      accountId,
      amount: tx.amount,
      currencyCode: currency,
      transactionDate: tx.date,
      splits: tx.splits.map((s) => ({
        amount: s.amount,
        categoryId: loaded.categoryIds[s.category],
      })),
    });
    loaded.transactionIds[tx.key] = made.id;
    return;
  }
  const made = await createTransaction(api, {
    accountId,
    amount: tx.amount,
    currencyCode: currency,
    transactionDate: tx.date,
    status: tx.status,
    ...(tx.category ? { categoryId: loaded.categoryIds[tx.category] } : {}),
  });
  loaded.transactionIds[tx.key] = made.id;
}

export async function loadBankingLedger(api: ApiClient): Promise<LoadedBanking> {
  const ledger = readGolden<BankingLedger>('ledger.json');
  // A fresh user reports in USD; the sheet is in the ledger's own currency.
  await api.patch('/users/preferences', { defaultCurrency: ledger.baseCurrency });
  const loaded: LoadedBanking = {
    ledger,
    accounts: {},
    categoryIds: {},
    transactionIds: {},
  };
  for (const c of ledger.categories) {
    loaded.categoryIds[c.key] = (await createCategory(api, { name: c.name, type: c.type })).id;
  }
  for (const a of ledger.accounts) {
    loaded.accounts[a.key] = await createAccount(api, {
      name: a.name,
      accountType: a.type,
      currencyCode: a.currency,
      openingBalance: a.opening,
    });
  }
  for (const tx of ledger.transactions) {
    await enterLedgerTransaction(api, loaded, ledger.baseCurrency, tx);
  }
  return loaded;
}
