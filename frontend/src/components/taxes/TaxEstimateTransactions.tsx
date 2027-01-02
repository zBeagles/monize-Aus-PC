'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { CollapsibleSummary } from '@/components/ui/CollapsibleSummary';
import { Input } from '@/components/ui/Input';
import { LinkifiedText } from '@/components/ui/LinkifiedText';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { Select } from '@/components/ui/Select';
import { SortableTh, TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { compareValues, useSortableTable } from '@/hooks/useSortableTable';
import { sumMoney } from '@/lib/format';
import { searchIncludes } from '@/lib/helpers/search-match';
import type { TaxIncomeTransaction } from '@/types/tax-estimate';

/** What each table keeps apart: its copy, its types and what the browser remembers. */
const TABLES = {
  income: {
    namespace: 'taxes.estimate.result.transactions',
    kinds: ['income', 'deduction'],
    collapsedKey: 'taxes.estimate.transactionsCollapsed',
    sortKey: 'taxes.estimate.transactions.sort',
    idPrefix: 'tax-transactions',
  },
  paid: {
    namespace: 'taxes.estimate.result.paidTransactions',
    kinds: ['withheld', 'tfn', 'franking'],
    collapsedKey: 'taxes.estimate.paidTransactionsCollapsed',
    sortKey: 'taxes.estimate.paidTransactions.sort',
    idPrefix: 'tax-paid-transactions',
  },
} as const;

type SortField = 'date' | 'payee' | 'category' | 'type' | 'amount';
type KindFilter = 'all' | TaxIncomeTransaction['kind'];

/** Where a row is kept: its register transaction, else the page that holds it. */
function rowLink(row: TaxIncomeTransaction): string {
  if (row.transactionId) {
    return `/transactions?targetTransactionId=${encodeURIComponent(row.transactionId)}`;
  }
  return row.kind === 'tfn' || row.kind === 'franking'
    ? '/taxes/investment-tax-statements'
    : '/investments';
}

/** Every row behind a figure of the estimate, folded until the reader opens it. */
export function TaxEstimateTransactions({
  table,
  rows,
}: {
  table: keyof typeof TABLES;
  rows: TaxIncomeTransaction[];
}) {
  const { namespace, kinds, collapsedKey, sortKey, idPrefix } = TABLES[table];
  const t = useTranslations(namespace);
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const [collapsed, setCollapsed] = useLocalStorage<boolean>(collapsedKey, true);
  const { sortField, sortDirection, handleSort } = useSortableTable<SortField>(sortKey, {
    field: 'date',
    direction: 'asc',
  });
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [categories, setCategories] = useState<string[]>([]);

  const categoryOptions = useMemo(
    () =>
      [...new Set(rows.map((row) => row.categoryName))]
        .sort((a, b) => a.localeCompare(b))
        .map((name) => ({ value: name, label: name })),
    [rows],
  );
  // A category picked in another year's rows must not hide this year's.
  const picked = categories.filter((name) => categoryOptions.some((o) => o.value === name));

  const shown = useMemo(() => {
    const key = (row: TaxIncomeTransaction): string | number | null => {
      switch (sortField) {
        case 'payee':
          return row.payee;
        case 'category':
          return row.categoryName;
        case 'type':
          return t(row.kind);
        case 'amount':
          return row.amount;
        default:
          return row.date;
      }
    };
    const sign = sortDirection === 'asc' ? 1 : -1;
    const text = search.trim();
    return rows
      .filter(
        (row) =>
          (kind === 'all' || row.kind === kind) &&
          (picked.length === 0 || picked.includes(row.categoryName)) &&
          (text === '' ||
            searchIncludes(`${row.payee ?? ''} ${row.description ?? ''} ${row.categoryName}`, text)),
      )
      .sort((a, b) => {
        const ka = key(a);
        const kb = key(b);
        // A row with no payee stays last in both directions.
        if (ka === null || kb === null) return compareValues(ka, kb);
        return compareValues(ka, kb) * sign || a.date.localeCompare(b.date);
      });
  }, [rows, sortField, sortDirection, search, kind, picked, t]);

  const header = (field: SortField, align?: 'right') => (
    <SortableTh<SortField>
      field={field}
      sortField={sortField}
      sortDirection={sortDirection}
      onSort={handleSort}
      align={align}
    >
      {t(field)}
    </SortableTh>
  );

  return (
    <CollapsibleSummary
      title={t('title', { count: rows.length })}
      showLabel={t('show')}
      hideLabel={t('hide')}
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      <div className={`${CARD_CLASS} overflow-hidden`}>
        <p className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
          {rows.length === 0 ? t('empty') : t('note')}
        </p>
        {rows.length > 0 && (
          <>
            <div className="grid gap-3 px-4 pb-3 sm:grid-cols-3">
              <Input
                id={`${idPrefix}-search`}
                type="search"
                label={t('search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <MultiSelect
                label={t('category')}
                placeholder={t('allCategories')}
                options={categoryOptions}
                value={picked}
                onChange={setCategories}
              />
              <Select
                id={`${idPrefix}-type`}
                label={t('type')}
                value={kind}
                onChange={(e) => setKind(e.target.value as KindFilter)}
                options={[
                  { value: 'all', label: t('allTypes') },
                  ...kinds.map((value) => ({ value, label: t(value) })),
                ]}
              />
            </div>
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 text-sm"
              role="status"
            >
              <span className="text-gray-600 dark:text-gray-400">
                {shown.length === 0
                  ? t('noMatch')
                  : t('showing', { shown: shown.length, total: rows.length })}
              </span>
              <span className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                {t('subtotal', {
                  amount: formatCurrency(sumMoney(shown.map((row) => row.amount)), 'AUD'),
                })}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className={TABLE_CLASS}>
                <thead>
                  <tr>
                    {header('date')}
                    {header('payee')}
                    {header('category')}
                    {header('type')}
                    {header('amount', 'right')}
                    <Th align="right">{t('link')}</Th>
                  </tr>
                </thead>
                <tbody className={TABLE_BODY_CLASS}>
                  {shown.map((row) => (
                    <tr key={row.id}>
                      <Td className="whitespace-nowrap">{formatDate(row.date)}</Td>
                      <Td>
                        {row.payee}
                        {row.description && (
                          <span className="block text-xs text-gray-500 dark:text-gray-400">
                            <LinkifiedText text={row.description} />
                          </span>
                        )}
                      </Td>
                      <Td>{row.categoryName}</Td>
                      <Td>{t(row.kind)}</Td>
                      <Td align="right" className="tabular-nums whitespace-nowrap">
                        {formatCurrency(row.amount, 'AUD')}
                      </Td>
                      <Td align="right" className="whitespace-nowrap">
                        <Link href={rowLink(row)} className="text-blue-600 hover:underline dark:text-blue-400">
                          {t('view')}
                        </Link>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </CollapsibleSummary>
  );
}
