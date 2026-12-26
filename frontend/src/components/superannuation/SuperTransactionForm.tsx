'use client';

import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { z } from 'zod';
import { withCategoryIcons } from '@/components/categories/CategoryPickerIcon';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { FormActions } from '@/components/ui/FormActions';
import { IconSelect } from '@/components/ui/IconSelect';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useFormDirtyNotify } from '@/hooks/useFormDirtyNotify';
import { useFormSubmitRef } from '@/hooks/useFormSubmitRef';
import {
  TRANSACTION_SUBMIT_MODE_KEY,
  useTransactionSubmitMode,
} from '@/hooks/useTransactionSubmitMode';
import { getMainAccountName } from '@/lib/account-utils';
import { getCategorySelectOptionsFor } from '@/lib/categoryUtils';
import { getErrorMessage } from '@/lib/errors';
import { entryDecimalPlaces, getCurrencySymbol } from '@/lib/format';
import {
  getRememberedTransactionDate,
  LAST_TRANSACTION_DATE_KEY,
  rememberTransactionDate,
} from '@/lib/lastTransactionDate';
import { isSuperDeduction } from '@/lib/super-transaction-type';
import { superannuationApi } from '@/lib/superannuation';
import type { Category } from '@/types/category';
import {
  SUPER_TRANSACTION_TYPES,
  type SuperannuationFund,
  type SuperOption,
  type SuperTransactionData,
} from '@/types/superannuation';

/** Contributions, then earnings, then what the fund takes out. */
const TYPE_ORDER = [
  'employer',
  'salarySacrifice',
  'personalConcessional',
  'nonConcessional',
  'earnings',
  'tax',
  'insurance',
  'fees',
  'other',
] as const satisfies readonly (typeof SUPER_TRANSACTION_TYPES)[number][];

const buildSchema = (t: (key: string) => string) =>
  z.object({
    type: z.enum(SUPER_TRANSACTION_TYPES),
    date: z.string().min(1, t('transaction.dateRequired')),
    amount: z
      .number({ error: t('transaction.amountRequired') })
      .refine((n) => n !== 0, t('transaction.amountRequired')),
    description: z.string().max(500),
    direction: z.enum(['in', 'out']),
    categoryId: z.string(),
    optionId: z.string(),
  });
type FormValues = z.infer<ReturnType<typeof buildSchema>>;

interface SuperTransactionFormProps {
  fund: SuperannuationFund;
  categories: Category[];
  /** The row being edited or copied, already read into this form's terms. */
  initial?: SuperTransactionData;
  /** Set when editing: the row to change. */
  transactionId?: string;
  defaultDate?: string;
  onSuccess?: () => void;
  onCreateAndNew?: () => void;
  onCancel?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  submitRef?: MutableRefObject<(() => void) | null>;
  onUseFullForm: () => void;
}

/**
 * Records what happens inside a super fund (docs/specs/superannuation.md 5g).
 * The reader picks the type; the server picks the category and the sign.
 */
export function SuperTransactionForm({
  fund,
  categories,
  initial,
  transactionId,
  defaultDate,
  onSuccess,
  onCreateAndNew,
  onCancel,
  onDirtyChange,
  submitRef,
  onUseFullForm,
}: SuperTransactionFormProps) {
  const t = useTranslations('taxes.superannuation');
  const tt = useTranslations('transactions');
  const today = useFinancialToday();
  const [busy, setBusy] = useState(false);
  const [submitMode, setSubmitMode] = useTransactionSubmitMode(TRANSACTION_SUBMIT_MODE_KEY);
  const canCreateAnother = !transactionId && !!onCreateAndNew;

  const schema = useMemo(() => buildSchema(t), [t]);
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: initial?.type ?? 'employer',
      date:
        initial?.date ??
        defaultDate ??
        getRememberedTransactionDate(LAST_TRANSACTION_DATE_KEY, today),
      amount: initial?.amount,
      description: initial?.description ?? '',
      direction: initial?.direction ?? 'in',
      categoryId: initial?.categoryId ?? '',
      optionId: '',
    },
  });
  const type = useWatch({ control, name: 'type' });

  const save = useCallback(
    async (values: FormValues) => {
      setBusy(true);
      try {
        await superannuationApi.saveTransaction(
          fund.accountId,
          {
            type: values.type,
            date: values.date,
            amount: values.amount,
            description: values.description.trim() || null,
            ...(values.type === 'earnings' &&
              values.optionId && { optionId: values.optionId }),
            ...(values.type === 'other' && {
              direction: values.direction,
              categoryId: values.categoryId || null,
            }),
          },
          transactionId,
        );
        toast.success(t(transactionId ? 'transaction.updated' : 'transaction.created'));
        if (!transactionId) rememberTransactionDate(LAST_TRANSACTION_DATE_KEY, values.date);
        if (canCreateAnother && submitMode === 'new') {
          // The next line of a statement is usually another type on this date.
          reset({ ...values, amount: undefined, description: '' });
          onCreateAndNew?.();
        } else {
          onSuccess?.();
        }
      } catch (error) {
        toast.error(getErrorMessage(error, t('transaction.failed')));
      } finally {
        setBusy(false);
      }
    },
    [canCreateAnother, fund.accountId, onCreateAndNew, onSuccess, reset, submitMode, t, transactionId],
  );
  useFormSubmitRef(submitRef, handleSubmit, save);

  // The fund's investment options, which earnings are filed under.
  const [options, setOptions] = useState<SuperOption[]>([]);
  useEffect(() => {
    if (fund.trackingMethod !== 'balance') return;
    let active = true;
    const load = async () => {
      try {
        const data = await superannuationApi.getOptions(fund.accountId);
        if (active) setOptions(data.options.filter((o) => o.kind === 'shared'));
      } catch {
        // The server still asks for an option when one is needed.
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [fund.accountId, fund.trackingMethod]);
  useFormDirtyNotify(isDirty, onDirtyChange);

  const categoryOptions = useMemo(
    () => [
      { value: '', label: t('transaction.noCategory') },
      ...withCategoryIcons(getCategorySelectOptionsFor(categories, 'category'), categories),
    ],
    [categories, t],
  );
  // Earnings are worked out from prices where the fund is tracked by units.
  const types = TYPE_ORDER.filter(
    (o) => o !== 'earnings' || fund.trackingMethod === 'balance' || initial?.type === 'earnings',
  );
  const mode = t('transaction.name');
  const help =
    type === 'earnings' || type === 'other' ? type : isSuperDeduction(type) ? 'out' : 'in';

  return (
    <form onSubmit={handleSubmit(save)} className="space-y-4" noValidate>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {t('transaction.intro', { fund: getMainAccountName(fund.accountName) })}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <Select
            id="super-transaction-type"
            label={t('transaction.type')}
            options={types.map((o) => ({ value: o, label: t(`transaction.types.${o}`) }))}
            {...register('type')}
          />
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {t(`transaction.help.${help}`)}
          </p>
        </div>
        <Controller
          control={control}
          name="date"
          render={({ field }) => (
            <DateInput
              id="super-transaction-date"
              label={t('transaction.date')}
              value={field.value}
              onDateChange={field.onChange}
              error={errors.date?.message}
            />
          )}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <CurrencyInput
              id="super-transaction-amount"
              label={t('transaction.amount')}
              prefix={getCurrencySymbol(fund.currencyCode)}
              decimalPlaces={entryDecimalPlaces(fund.currencyCode)}
              value={field.value}
              onChange={field.onChange}
              error={errors.amount?.message}
            />
          )}
        />
        {type === 'other' ? (
          <Select
            id="super-transaction-direction"
            label={t('transaction.direction')}
            options={[
              { value: 'in', label: t('transaction.moneyIn') },
              { value: 'out', label: t('transaction.moneyOut') },
            ]}
            {...register('direction')}
          />
        ) : (
          <p className="self-end pb-2 text-sm text-gray-600 dark:text-gray-400">
            {t(type === 'earnings' ? 'transaction.earningsCategoryHelp' : 'transaction.categoryHelp')}
          </p>
        )}
      </div>
      {type === 'earnings' && options.length > 0 && (
        <Select
          id="super-transaction-option"
          label={t('options.option')}
          options={[
            { value: '', label: t('options.choose') },
            ...options.map((o) => ({ value: o.id, label: o.name })),
          ]}
          {...register('optionId')}
        />
      )}
      {type === 'other' && (
        <Controller
          control={control}
          name="categoryId"
          render={({ field }) => (
            <IconSelect
              id="super-transaction-category"
              label={t('transaction.category')}
              options={categoryOptions}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      )}
      <Input
        id="super-transaction-description"
        label={t('transaction.description')}
        maxLength={500}
        error={errors.description?.message}
        {...register('description')}
      />
      <FormActions
        fillOnPhone
        onCancel={onCancel}
        submitLabel={tt(transactionId ? 'form.submitUpdate' : 'form.submitCreate', { mode })}
        isSubmitting={busy}
        secondaryActions={
          <Button type="button" variant="outline" onClick={onUseFullForm} disabled={busy}>
            {t('transaction.fullForm')}
          </Button>
        }
        submitOptions={
          canCreateAnother
            ? [
                {
                  id: 'close',
                  label: tt('form.submitCreate', { mode }),
                  description: tt('form.submitCreateDescription'),
                },
                {
                  id: 'new',
                  label: tt('form.submitCreateAndNew', { mode }),
                  description: tt('form.submitCreateAndNewDescription'),
                },
              ]
            : undefined
        }
        selectedSubmitOptionId={submitMode}
        onSubmitOptionChange={(id) => setSubmitMode(id === 'new' ? 'new' : 'close')}
        submitOptionsLabel={tt('form.submitOptions')}
      />
    </form>
  );
}
