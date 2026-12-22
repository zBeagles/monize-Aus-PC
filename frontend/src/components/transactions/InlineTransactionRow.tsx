'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Combobox } from '@/components/ui/Combobox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { payeePickerOptions } from '@/components/payees/withPayeeIcons';
import { registerColumnClass, registerColumnFallbackClass } from '@/components/transactions/register-columns';
import { buildCategoryPickerOptions, signAmountByCategory } from '@/lib/categoryUtils';
import { entryDecimalPlaces, moneyDecimalsForCurrency, roundMoney } from '@/lib/format';
import { createPayeeFromName } from '@/lib/payee-create';
import { transactionsApi } from '@/lib/transactions';
import { getErrorMessage } from '@/lib/errors';
import { inputBaseClasses, cn } from '@/lib/utils';
import { Category } from '@/types/category';
import { Payee } from '@/types/payee';
import { Transaction, TransactionStatus, UpdateTransactionData } from '@/types/transaction';

export interface InlineEditLists {
  payees: Payee[];
  categories: Category[];
}

interface InlineTransactionRowProps extends InlineEditLists {
  transaction: Transaction;
  cellPadding: string;
  isSingleAccountView: boolean;
  selectionMode?: boolean;
  groupedByDate: boolean;
  /** Folio: Payment and Deposit columns, and the memo inline after the payee. */
  splitAmount: boolean;
  hideMemo: boolean;
  showRunningBalance: boolean;
  runningBalanceCell: React.ReactNode;
  hidden: ReadonlySet<string>;
  /** Told whether the row holds unsaved edits, so a click elsewhere cannot drop them. */
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
  onSaved: () => void;
  onOpenFull: () => void;
}

interface Draft {
  transactionDate: string;
  payeeId: string;
  payeeName: string;
  categoryId: string;
  description: string;
  referenceNumber: string;
  amount: number | undefined;
}

function draftOf(tx: Transaction): Draft {
  return {
    transactionDate: tx.transactionDate.slice(0, 10),
    payeeId: tx.payeeId ?? '',
    payeeName: tx.payeeName ?? tx.payee?.name ?? '',
    categoryId: tx.categoryId ?? '',
    description: tx.description ?? '',
    referenceNumber: tx.referenceNumber ?? '',
    amount: roundMoney(Number(tx.amount), moneyDecimalsForCurrency(tx.currencyCode)),
  };
}

/** Only what the reader changed: an unchanged field is never sent back. */
function changesBetween(before: Draft, after: Draft): UpdateTransactionData {
  const changes: Record<string, unknown> = {};
  if (after.transactionDate !== before.transactionDate) {
    changes.transactionDate = after.transactionDate;
  }
  if (after.payeeId !== before.payeeId || after.payeeName !== before.payeeName) {
    changes.payeeId = after.payeeId || null;
    changes.payeeName = after.payeeName || null;
  }
  if (after.categoryId !== before.categoryId) changes.categoryId = after.categoryId || null;
  if (after.description !== before.description) changes.description = after.description || null;
  if (after.referenceNumber !== before.referenceNumber) {
    changes.referenceNumber = after.referenceNumber || null;
  }
  if (after.amount !== before.amount) changes.amount = after.amount;
  return changes as UpdateTransactionData;
}

/**
 * The register row turned into fields (issue #145): date, payee, category,
 * description, ref number and amount, saved with Enter and dropped with Escape.
 * The list offers it only on an ordinary transaction; a transfer, split,
 * investment, void or joint-account row opens the full form instead.
 */
export function InlineTransactionRow({
  transaction,
  payees,
  categories,
  cellPadding,
  isSingleAccountView,
  selectionMode,
  groupedByDate,
  splitAmount,
  hideMemo,
  showRunningBalance,
  runningBalanceCell,
  hidden,
  onDirtyChange,
  onClose,
  onSaved,
  onOpenFull,
}: InlineTransactionRowProps) {
  const t = useTranslations('transactions');
  const tc = useTranslations('common');
  const [original] = useState(() => draftOf(transaction));
  const [draft, setDraft] = useState(original);
  // Saving reads the ref: a field that commits on blur has updated it before
  // React has re-rendered with the new value.
  const draftRef = useRef(original);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [confirmReconciled, setConfirmReconciled] = useState(false);
  const isVisible = (id: string) => !hidden.has(id);
  // A foreign-currency entry's amount is tied to its rate, which the full form holds.
  const isForeign = !!transaction.originalCurrencyCode;

  const payeeOptions = useMemo(() => payeePickerOptions(payees), [payees]);
  const categoryOptions = useMemo(
    () =>
      buildCategoryPickerOptions(categories, 'category', (category, label) => ({
        value: category.id,
        label,
      })),
    [categories],
  );

  // A row that leaves the page (filter, pager) takes its edit with it, so it
  // must not go on blocking clicks on the other rows.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const update = (patch: Partial<Draft>) => {
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    onDirtyChange(Object.keys(changesBetween(original, next)).length > 0);
  };

  // Choosing a category puts the amount's sign where the form would put it.
  const categoryPatch = (categoryId: string): Partial<Draft> => {
    const category = categories.find((c) => c.id === categoryId);
    const amount = draftRef.current.amount;
    if (!category || isForeign || !amount) return { categoryId };
    return { categoryId, amount: signAmountByCategory(amount, undefined, category) };
  };

  const handlePayee = (payeeId: string, payeeName: string) => {
    const defaultCategoryId = payees.find((p) => p.id === payeeId)?.defaultCategoryId;
    update({
      payeeId,
      payeeName,
      ...(defaultCategoryId && !draftRef.current.categoryId ? categoryPatch(defaultCategoryId) : {}),
    });
  };

  const handlePayeeCreate = async (name: string) => {
    if (!name.trim()) return;
    update({ payeeId: '', payeeName: name.trim() });
    try {
      const outcome = await createPayeeFromName(name, { deferContactLookup: true });
      if (outcome && outcome.kind !== 'inactive') {
        update({ payeeId: outcome.payee.id, payeeName: outcome.payee.name });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, t('list.inline.saveError')));
    }
  };

  const save = async (confirmed = false) => {
    if (savingRef.current) return;
    const changes = changesBetween(original, draftRef.current);
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    if (draftRef.current.amount === undefined) {
      toast.error(t('list.inline.amountRequired'));
      return;
    }
    // Only the date and amount feed a reconciliation match.
    if (
      !confirmed &&
      transaction.status === TransactionStatus.RECONCILED &&
      ('transactionDate' in changes || 'amount' in changes)
    ) {
      setConfirmReconciled(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await transactionsApi.update(transaction.id, changes);
      toast.success(t('form.toasts.transactionUpdated'));
      onClose();
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error, t('list.inline.saveError')));
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>) => {
    // A picker or date shortcut that used the key has already claimed it, and
    // a dialog portalled out of the row (calculator, confirm) is not the row.
    if (e.defaultPrevented || !e.currentTarget.contains(e.target as Node)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Enter' || (e.target as HTMLElement).tagName === 'BUTTON') return;
    e.preventDefault();
    (e.target as HTMLElement).blur();
    void save();
  };

  const descriptionField = (
    <input
      type="text"
      aria-label={t('list.header.description')}
      placeholder={t('list.header.description')}
      value={draft.description}
      maxLength={5000}
      onChange={(e) => update({ description: e.target.value })}
      className={cn(inputBaseClasses, 'min-w-32')}
    />
  );

  const refNumberField = (
    <input
      type="text"
      aria-label={t('list.header.refNumber')}
      placeholder={t('list.header.refNumber')}
      value={draft.referenceNumber}
      maxLength={100}
      onChange={(e) => update({ referenceNumber: e.target.value })}
      className={cn(inputBaseClasses, 'min-w-24')}
    />
  );

  return (
    <tr
      onKeyDown={handleKeyDown}
      className="ui-register-row bg-blue-50 dark:bg-blue-900/20 align-top"
    >
      {selectionMode && <td className={cellPadding} />}
      {!groupedByDate && (
        <td className={cellPadding}>
          <div className="min-w-36">
            <DateInput
              aria-label={t('list.header.date')}
              value={draft.transactionDate}
              onDateChange={(date) => update({ transactionDate: date })}
              autoFocus
            />
          </div>
        </td>
      )}
      {!isSingleAccountView && (
        <td className={`${cellPadding} whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 ${registerColumnClass('account')}`}>
          {transaction.account?.name || '-'}
        </td>
      )}
      <td className={cellPadding}>
        <div className="min-w-40 space-y-1">
          {groupedByDate && (
            <DateInput
              aria-label={t('list.header.date')}
              value={draft.transactionDate}
              onDateChange={(date) => update({ transactionDate: date })}
              autoFocus
            />
          )}
          <Combobox
            aria-label={t('list.header.payee')}
            placeholder={t('list.header.payee')}
            options={payeeOptions}
            value={draft.payeeId}
            initialDisplayValue={draft.payeeName}
            onChange={handlePayee}
            onCreateNew={handlePayeeCreate}
            allowCustomValue
            submitOnIdleEnter
            valueIsId
            usePortal
          />
          {splitAmount && !hideMemo && descriptionField}
          {/* Description and ref # are only columns on a very wide register;
              below that they are edited here. */}
          {isVisible('description') && (
            <div className={registerColumnFallbackClass('description')}>{descriptionField}</div>
          )}
          {isVisible('refNumber') && (
            <div className={registerColumnFallbackClass('refNumber')}>{refNumberField}</div>
          )}
        </div>
      </td>
      <td className={`${cellPadding} ${registerColumnClass('category')}`}>
        <div className="min-w-40">
          <Combobox
            aria-label={t('list.header.category')}
            placeholder={t('list.header.category')}
            options={categoryOptions}
            value={draft.categoryId}
            initialDisplayValue={transaction.category?.name || ''}
            onChange={(id) => update(categoryPatch(id))}
            submitOnIdleEnter
            valueIsId
            usePortal
          />
        </div>
      </td>
      {isVisible('description') && (
        <td className={`${cellPadding} ${registerColumnClass('description')}`}>{descriptionField}</td>
      )}
      {isVisible('refNumber') && (
        <td className={`${cellPadding} ${registerColumnClass('refNumber')}`}>
          {refNumberField}
        </td>
      )}
      {isVisible('tags') && <td className={`${cellPadding} ${registerColumnClass('tags')}`} />}
      {isVisible('attachments') && <td className={`${cellPadding} ${registerColumnClass('attachments')}`} />}
      <td className={cellPadding} colSpan={splitAmount ? 2 : 1}>
        <div className="min-w-32">
          <CurrencyInput
            aria-label={t('list.header.amount')}
            value={draft.amount}
            decimalPlaces={entryDecimalPlaces(transaction.currencyCode)}
            disabled={isForeign}
            title={isForeign ? t('list.inline.foreignAmount') : undefined}
            allowSignToggle
            onChange={(value) =>
              update({
                amount:
                  value === undefined
                    ? undefined
                    : signAmountByCategory(
                        value,
                        draftRef.current.amount,
                        categories.find((c) => c.id === draftRef.current.categoryId),
                      ),
              })
            }
          />
        </div>
      </td>
      {showRunningBalance && (
        <td className={`${cellPadding} whitespace-nowrap text-sm font-medium text-right`}>
          {runningBalanceCell}
        </td>
      )}
      {isVisible('status') && <td className={`${cellPadding} ${registerColumnClass('status')}`} />}
      <td className={`${cellPadding} whitespace-nowrap text-right text-sm font-medium space-x-2 ${registerColumnClass('actions')} sticky right-0 bg-blue-50 dark:bg-gray-800`}>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="text-blue-600 hover:text-blue-900 dark:text-blue-400 dark:hover:text-blue-300 disabled:opacity-50"
        >
          {tc('save')}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          {tc('cancel')}
        </button>
        <button
          type="button"
          onClick={onOpenFull}
          title={t('list.inline.moreTitle')}
          className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          {t('list.inline.more')}
        </button>
        <ConfirmDialog
          isOpen={confirmReconciled}
          title={t('form.reconciledConfirm.title')}
          message={t('form.reconciledConfirm.message')}
          confirmLabel={t('form.reconciledConfirm.confirm')}
          variant="warning"
          pushHistory
          onConfirm={() => {
            setConfirmReconciled(false);
            void save(true);
          }}
          onCancel={() => setConfirmReconciled(false)}
        />
      </td>
    </tr>
  );
}
