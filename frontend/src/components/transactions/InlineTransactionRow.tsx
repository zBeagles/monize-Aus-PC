'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Combobox } from '@/components/ui/Combobox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { MakeAliasButton } from '@/components/payees/MakeAliasButton';
import { payeePickerOptions } from '@/components/payees/withPayeeIcons';
import { Button } from '@/components/ui/Button';
import { buildCategoryPickerOptions, signAmountByCategory } from '@/lib/categoryUtils';
import { entryDecimalPlaces, moneyDecimalsForCurrency, roundMoney } from '@/lib/format';
import { createPayeeFromName } from '@/lib/payee-create';
import { MergeDuplicatesModal } from './MergeDuplicatesModal';
import { noteKeepingPayeeName } from './transaction-note-merge';
import { transactionsApi } from '@/lib/transactions';
import { scheduledTransactionsApi } from '@/lib/scheduled-transactions';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { getErrorMessage } from '@/lib/errors';
import { inputBaseClasses, cn } from '@/lib/utils';
import { Category } from '@/types/category';
import { Payee } from '@/types/payee';
import { Transaction, TransactionStatus, UpdateTransactionData } from '@/types/transaction';
import type { ScheduledMatch, ScheduledMatches } from '@/types/scheduled-transaction';

export interface InlineEditLists {
  payees: Payee[];
  categories: Category[];
}

interface InlineTransactionRowProps extends InlineEditLists {
  transaction: Transaction;
  /** The register's column count: the editor is one cell across all of them. */
  colSpan: number;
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
 * When the server finds a bill or deposit this transaction pays, it is named
 * here with a Match button; Other bill lets the reader choose one by hand, and Merge
 * folds duplicate lines into this one.
 * The list offers it only on an ordinary transaction; a transfer, split,
 * investment, void or joint-account row opens the full form instead.
 */
export function InlineTransactionRow({
  transaction,
  payees,
  categories,
  colSpan,
  onDirtyChange,
  onClose,
  onSaved,
  onOpenFull,
}: InlineTransactionRowProps) {
  const t = useTranslations('transactions');
  const tc = useTranslations('common');
  const [original, setOriginal] = useState(() => draftOf(transaction));
  const [draft, setDraft] = useState(original);
  // Saving reads the ref: a field that commits on blur has updated it before
  // React has re-rendered with the new value.
  const draftRef = useRef(original);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [confirmReconciled, setConfirmReconciled] = useState(false);
  // A foreign-currency entry's amount is tied to its rate, which the full form holds.
  const isForeign = !!transaction.originalCurrencyCode;

  // Payees created or merged away from this row, ahead of the list's reload.
  const [aliasChange, setAliasChange] = useState<{ added: Payee[]; removedIds: string[] }>({
    added: [],
    removedIds: [],
  });
  const knownPayees = useMemo(
    () =>
      [...payees, ...aliasChange.added.filter((a) => !payees.some((p) => p.id === a.id))].filter(
        (p) => !aliasChange.removedIds.includes(p.id),
      ),
    [payees, aliasChange],
  );
  const payeeOptions = useMemo(() => payeePickerOptions(knownPayees), [knownPayees]);
  const categoryOptions = useMemo(
    () =>
      buildCategoryPickerOptions(categories, 'category', (category, label) => ({
        value: category.id,
        label,
      })),
    [categories],
  );

  const { formatDate } = useDateFormat();
  const { formatCurrency } = useNumberFormat();
  const [{ match, options, held }, setMatches] = useState<ScheduledMatches>({
    match: null,
    options: [],
    held: null,
  });
  // The picker for choosing a bill by hand, and the one chosen.
  const [merging, setMerging] = useState(false);
  const [mergeId, setMergeId] = useState('');
  const [deduping, setDeduping] = useState(false);
  useEffect(() => {
    let stale = false;
    scheduledTransactionsApi
      .findMatch(transaction.id)
      .then((found) => {
        if (!stale) setMatches(found);
      })
      // A suggestion only: without it the row still edits.
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [transaction.id]);

  const confirmMatch = async (chosen: ScheduledMatch | null | undefined) => {
    if (!chosen || savingRef.current) return;
    if (Object.keys(changesBetween(original, draftRef.current)).length > 0) {
      toast.error(t('list.inline.matchUnsaved'));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await scheduledTransactionsApi.match(transaction.id, chosen);
      toast.success(
        t(result.held ? 'list.inline.heldToast' : 'list.inline.matched', { name: chosen.name }),
      );
      onClose();
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error, t('list.inline.matchError')));
      savingRef.current = false;
      setSaving(false);
    }
  };

  const unmatch = async () => {
    try {
      await scheduledTransactionsApi.unmatch(transaction.id);
      onClose();
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error, t('list.inline.matchError')));
    }
  };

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
    const defaultCategoryId = knownPayees.find((p) => p.id === payeeId)?.defaultCategoryId;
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

  const handleAliasApplied = (payee: Payee, removedPayeeId?: string, unusedIds: string[] = []) => {
    setAliasChange((prev) => ({
      added: [...prev.added, payee],
      removedIds: [...prev.removedIds, ...unusedIds, ...(removedPayeeId ? [removedPayeeId] : [])],
    }));
    // A merge writes the old name into the stored note; keep it in the one here.
    if (removedPayeeId) {
      const alias = draftRef.current.payeeName;
      const keep = (note: string) => noteKeepingPayeeName(note, alias, payee.name);
      setOriginal((prev) => ({ ...prev, description: keep(prev.description) }));
      update({ description: keep(draftRef.current.description) });
    }
    handlePayee(payee.id, payee.name);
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

  // Smaller than a form's fields, so the editor stays close to a row's height.
  const textFieldClass = cn(inputBaseClasses, 'min-w-0');

  return (
    <tr onKeyDown={handleKeyDown} className="ui-register-row bg-blue-50 dark:bg-blue-900/20">
      <td colSpan={colSpan} className="px-3 py-2 shadow-[inset_3px_0_0] shadow-blue-500">
        {/* Two lines: date, payee, category and amount, then ref #, description and the buttons. */}
        <div className="grid grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_minmax(10rem,max-content)] items-center gap-2 [&_input]:py-1! [&_input]:text-xs!">
          <DateInput
            aria-label={t('list.header.date')}
            value={draft.transactionDate}
            onDateChange={(date) => update({ transactionDate: date })}
            autoFocus
          />
          <div className="flex items-stretch gap-1">
            <div className="flex-1 min-w-0">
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
            </div>
            <MakeAliasButton
              name={draft.payeeName}
              payees={knownPayees}
              onApplied={handleAliasApplied}
            />
          </div>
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
          <input
            type="text"
            aria-label={t('list.header.refNumber')}
            placeholder={t('list.header.refNumber')}
            value={draft.referenceNumber}
            maxLength={100}
            onChange={(e) => update({ referenceNumber: e.target.value })}
            className={textFieldClass}
          />
          <input
            type="text"
            aria-label={t('list.header.description')}
            placeholder={t('list.header.description')}
            value={draft.description}
            maxLength={5000}
            onChange={(e) => update({ description: e.target.value })}
            className={cn(textFieldClass, 'col-span-2')}
          />
          <div className="flex items-center justify-end gap-1">
            {match && (
              <Button
                size="sm"
                variant="secondary"
                className="px-2! py-1! text-xs!"
                onClick={() => void confirmMatch(match)}
                disabled={saving}
                title={t('list.inline.matchTitle')}
              >
                {t('list.inline.match')}
              </Button>
            )}
            {options.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                className="px-2! py-1! text-xs!"
                onClick={() => setMerging((open) => !open)}
                disabled={saving}
                aria-expanded={merging}
                title={t('list.inline.mergeTitle')}
              >
                {t('list.inline.otherBill')}
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              className="px-2! py-1! text-xs!"
              onClick={() => {
                if (Object.keys(changesBetween(original, draftRef.current)).length > 0) {
                  toast.error(t('list.inline.matchUnsaved'));
                  return;
                }
                setDeduping(true);
              }}
              disabled={saving}
              title={t('list.merge.buttonTitle')}
            >
              {t('list.inline.merge')}
            </Button>
            <Button size="sm" className="px-2! py-1! text-xs!" onClick={() => void save()} disabled={saving}>
              {tc('save')}
            </Button>
            <Button size="sm" variant="outline" className="px-2! py-1! text-xs!" onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="px-2! py-1! text-xs!"
              onClick={onOpenFull}
              title={t('list.inline.moreTitle')}
            >
              {t('list.inline.more')}
            </Button>
          </div>
        </div>
        {match && (
          <p className="mt-1 text-right text-xs text-gray-600 dark:text-gray-300">
            {t('list.inline.matchFound', {
              name: match.name,
              date: formatDate(match.dueDate),
              amount: formatCurrency(match.amount, match.currencyCode),
            })}
          </p>
        )}
        {held && (
          <div className="mt-1 flex items-center justify-end gap-2 text-xs text-gray-600 dark:text-gray-300">
            <span>
              {t('list.inline.held', { name: held.name, date: formatDate(held.dueDate) })}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="px-2! py-1! text-xs!"
              onClick={() => void unmatch()}
            >
              {t('list.inline.unmatch')}
            </Button>
          </div>
        )}
        {merging && (
          <div className="mt-2 flex items-center justify-end gap-2 [&_input]:py-1! [&_input]:text-xs!">
            <div className="w-96 max-w-full">
              <Combobox
                aria-label={t('list.inline.mergeInto')}
                placeholder={t('list.inline.mergeInto')}
                options={options.map((option) => ({
                  value: option.scheduledTransactionId,
                  label: t('list.inline.mergeOption', {
                    name: option.name,
                    date: formatDate(option.dueDate),
                    amount: formatCurrency(option.amount, option.currencyCode),
                  }),
                }))}
                value={mergeId}
                onChange={(id) => setMergeId(id)}
                openOnFocus
                valueIsId
                usePortal
              />
            </div>
            <Button
              size="sm"
              className="px-2! py-1! text-xs!"
              onClick={() =>
                void confirmMatch(options.find((o) => o.scheduledTransactionId === mergeId))
              }
              disabled={saving || !mergeId}
            >
              {t('list.inline.mergeConfirm')}
            </Button>
          </div>
        )}
        {deduping && (
          <MergeDuplicatesModal
            transactionId={transaction.id}
            onClose={() => setDeduping(false)}
            onMerged={() => {
              onClose();
              onSaved();
            }}
          />
        )}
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
