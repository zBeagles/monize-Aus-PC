'use client';

import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react';
import { TransactionFormPlaceholder } from '@/components/transactions/TransactionFormPlaceholder';
import { categoriesApi } from '@/lib/categories';
import { fundLedgerId, isPlainSuperRow, readSuperRow } from '@/lib/super-transaction-type';
import { superannuationApi } from '@/lib/superannuation';
import { SuperTransactionForm } from './SuperTransactionForm';
import type { Account } from '@/types/account';
import type { Category } from '@/types/category';
import type { SuperannuationFund, SuperannuationSettings } from '@/types/superannuation';
import type { Transaction } from '@/types/transaction';

interface SuperTransactionGateProps {
  /** Every account; only an investment account is looked up as a fund. */
  accounts: readonly Account[];
  /** The account a new entry is for; leave it out when there is no single one. */
  accountId?: string;
  transaction?: Transaction;
  duplicateFrom?: Transaction;
  defaultDate?: string;
  onSuccess?: () => void;
  onCreateAndNew?: () => void;
  onCancel?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  submitRef?: MutableRefObject<(() => void) | null>;
  /** The ordinary transaction form, shown for every account that is not a super fund. */
  children: ReactNode;
}

interface Loaded {
  accountId: string;
  fund: SuperannuationFund;
  settings: SuperannuationSettings;
  categories: Category[];
}

/**
 * Shows the super form in place of the ordinary one where the entry belongs to
 * a super fund (docs/specs/superannuation.md 5g). A lookup that fails or is
 * refused (a delegate) leaves the ordinary form, which can record everything.
 */
export function SuperTransactionGate({
  accounts,
  accountId,
  transaction,
  duplicateFrom,
  children,
  ...form
}: SuperTransactionGateProps) {
  const source = transaction ?? duplicateFrom;
  const entryAccountId = source
    ? isPlainSuperRow(source)
      ? source.accountId
      : undefined
    : accountId;
  const target = accounts.find(
    (a) => a.id === entryAccountId && a.accountType === 'INVESTMENT',
  )?.id;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [checkedId, setCheckedId] = useState<string | null>(null);
  const [fullForm, setFullForm] = useState(false);

  useEffect(() => {
    if (!target) return;
    let active = true;
    const load = async () => {
      try {
        const fund = (await superannuationApi.listFunds()).find(
          (f) => fundLedgerId(f) === target || (!source && f.accountId === target),
        );
        if (fund) {
          const [settings, categories] = await Promise.all([
            superannuationApi.getSettings(),
            categoriesApi.getAll(),
          ]);
          if (active) setLoaded({ accountId: target, fund, settings, categories });
        }
      } catch {
        // The ordinary form records the entry just as well.
      }
      if (active) setCheckedId(target);
    };
    void load();
    return () => {
      active = false;
    };
  }, [target, source]);

  if (!target || fullForm) return <>{children}</>;
  if (checkedId !== target) return <TransactionFormPlaceholder />;
  if (loaded?.accountId !== target) return <>{children}</>;
  return (
    <SuperTransactionForm
      {...form}
      fund={loaded.fund}
      categories={loaded.categories}
      initial={source && readSuperRow(source, loaded.fund, loaded.settings)}
      transactionId={transaction?.id}
      onUseFullForm={() => setFullForm(true)}
    />
  );
}
