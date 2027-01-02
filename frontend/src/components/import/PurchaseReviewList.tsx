'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { ExclamationTriangleIcon, ShoppingBagIcon } from '@heroicons/react/24/outline';
import { BulkConfirmDialog } from '@/components/email-receipts/BulkConfirmDialog';
import { EmailReceiptDetailDialog } from '@/components/email-receipts/EmailReceiptDetailDialog';
import { ReceiptListTable } from '@/components/email-receipts/ReceiptListTable';
import { useReceiptBulkActions } from '@/components/email-receipts/useReceiptBulkActions';
import { useReceiptBulkProcessing } from '@/components/email-receipts/useReceiptBulkProcessing';
import { ReceiptSearchBar } from '@/components/email-receipts/ReceiptSearchBar';
import { useReceiptSearch } from '@/components/email-receipts/useReceiptSearch';
import { SplitPurchaseDialog } from '@/components/import/SplitPurchaseDialog';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ListBottomPager } from '@/components/ui/ListBottomPager';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import type { RowAction } from '@/components/ui/row-actions';
import { SEGMENTED_GROUP_CLASS, segmentClass } from '@/components/ui/segmented-control';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useReceiptParserLookups } from '@/hooks/useReceiptParserLookups';
import { emailReceiptsApi } from '@/lib/email-receipts-api';
import { canReprocessReceipt, isReceiptActionable } from '@/lib/email-receipts-format';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { isBulkApprovable } from '@/lib/receipt-selection';
import {
  EMAIL_RECEIPT_STATUSES,
  type EmailReceiptListItem,
  type EmailReceiptStatus,
  type EmailReceiptStatusCounts,
} from '@/types/email-receipts';

const logger = createLogger('PurchaseReview');

const PAGE_SIZE = 50;
const LINKABLE: readonly EmailReceiptStatus[] = ['ambiguous', 'unmatched'];

type Filter = 'all' | EmailReceiptStatus;
/** `items === null` is a request that failed. */
interface Loaded {
  filter: Filter;
  page: number;
  searchKey: string;
  items: EmailReceiptListItem[] | null;
}

/**
 * The review of uploaded PayPal and Amazon purchases. The same receipts, detail
 * dialog and commands as the Email Receipts list, narrowed by the server to
 * export purchases that have not been applied, so an applied one leaves the list.
 */
export function PurchaseReviewList({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations('import.purchaseReview');
  const tr = useTranslations('emailReceipts.receipts');
  const tc = useTranslations('common');
  const { formatNumber } = useNumberFormat();
  const { state: lookups } = useReceiptParserLookups();

  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [counts, setCounts] = useState<EmailReceiptStatusCounts | null>(null);
  const [selected, setSelected] = useState<ReadonlyMap<string, EmailReceiptListItem>>(new Map());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<EmailReceiptListItem | null>(null);
  const [splitting, setSplitting] = useState<EmailReceiptListItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const latest = useRef(0);
  const receiptSearch = useReceiptSearch({ urlTab: null });
  const { search, key: searchKey } = receiptSearch;
  // A new search starts at the first page with nothing ticked.
  const [seenSearchKey, setSeenSearchKey] = useState(searchKey);
  if (seenSearchKey !== searchKey) {
    setSeenSearchKey(searchKey);
    setPage(1);
    setSelected(new Map());
  }

  const reload = useCallback(async () => setVersion((v) => v + 1), []);

  useEffect(() => {
    const request = ++latest.current;
    const status = filter === 'all' ? undefined : filter;
    const query = { ...search, origin: 'export' as const };
    emailReceiptsApi.receipts
      .list(status, undefined, undefined, (page - 1) * PAGE_SIZE, query)
      .then((items) => {
        if (request !== latest.current) return;
        // The last rows of this page were applied or deleted: step back.
        if (items.length === 0 && page > 1) setPage(page - 1);
        else setLoaded({ filter, page, searchKey, items });
      })
      .catch((error) => {
        if (request !== latest.current) return;
        logger.error(error);
        setLoaded({ filter, page, searchKey, items: null });
      });
    emailReceiptsApi.receipts
      .getStatusCounts(query)
      .then((found) => {
        if (request === latest.current) setCounts(found);
      })
      .catch((error) => {
        if (request !== latest.current) return;
        logger.error(error);
        setCounts(null);
      });
  }, [filter, page, search, searchKey, version, refreshKey]);

  const clear = useCallback(() => setSelected(new Map()), []);
  const bulk = useReceiptBulkActions({ reload, onDone: clear });
  const processing = useReceiptBulkProcessing({ reload, onDone: clear });
  const locked = bulk.running || processing.running;

  const categoryLabels = useMemo(
    () =>
      lookups.status === 'ready' ? new Map(lookups.lookups.categories.map((o) => [o.value, o.label])) : null,
    [lookups],
  );

  const run = async (receipt: EmailReceiptListItem, work: () => Promise<unknown>, done: string, failed: string) => {
    setBusyId(receipt.id);
    try {
      await work();
      toast.success(done);
      await reload();
    } catch (error) {
      logger.error(error);
      toast.error(getErrorMessage(error, failed));
    } finally {
      setBusyId(null);
    }
  };

  const actionsFor = (receipt: EmailReceiptListItem): RowAction[] => {
    const disabled = busyId === receipt.id || locked;
    return [
      {
        key: 'view',
        label: tr('actions.view'),
        icon: 'view',
        tone: 'view',
        disabled,
        onClick: () => setDetailId(receipt.id),
      },
      {
        key: 'approve',
        label: tr('actions.approve'),
        icon: 'post',
        tone: 'success',
        disabled,
        hidden: receipt.status !== 'review' || receipt.displayState !== 'proposed',
        onClick: () =>
          void run(
            receipt,
            async () => {
              if (!receipt.aiReviewRequestId) throw new Error('no proposal');
              await emailReceiptsApi.receipts.approveProposal(receipt.aiReviewRequestId);
            },
            tr('toasts.approved'),
            tr('toasts.approveFailed'),
          ),
      },
      {
        key: 'unmatch',
        label: t('unmatch'),
        icon: 'close',
        tone: 'warning',
        disabled,
        hidden: !receipt.transaction || receipt.displayState === 'applied',
        onClick: () =>
          void run(
            receipt,
            () => emailReceiptsApi.receipts.unmatch(receipt.id),
            t('unmatched'),
            t('unmatchFailed'),
          ),
      },
      {
        key: 'split',
        label: t('split'),
        icon: 'duplicate',
        tone: 'primary',
        disabled,
        hidden: !receipt.splittable || receipt.displayState === 'applied',
        onClick: () => setSplitting(receipt),
      },
      {
        key: 'merge',
        label: t('merge'),
        icon: 'merge',
        tone: 'accent',
        disabled,
        hidden: !receipt.mergeable || receipt.displayState === 'applied',
        onClick: () =>
          void run(
            receipt,
            () => emailReceiptsApi.receipts.merge(receipt.id),
            t('merged'),
            t('mergeFailed'),
          ),
      },
      {
        key: 'link',
        label: tr('actions.link'),
        icon: 'transactions',
        tone: 'primary',
        disabled,
        hidden: !LINKABLE.includes(receipt.status),
        onClick: () => setDetailId(receipt.id),
      },
      {
        key: 'reprocess',
        label: tr('actions.reprocess'),
        icon: 'reopen',
        tone: 'primary',
        disabled,
        hidden: !canReprocessReceipt(receipt),
        onClick: () =>
          void run(
            receipt,
            () => emailReceiptsApi.receipts.reprocess(receipt.id),
            tr('toasts.reprocessed'),
            tr('toasts.reprocessFailed'),
          ),
      },
      {
        key: 'ignore',
        label: tr('actions.ignore'),
        icon: 'skip',
        tone: 'warning',
        disabled,
        hidden: !isReceiptActionable(receipt),
        onClick: () =>
          void run(
            receipt,
            () => emailReceiptsApi.receipts.ignore(receipt.id),
            tr('toasts.ignored'),
            tr('toasts.ignoreFailed'),
          ),
      },
      {
        key: 'delete',
        label: tc('delete'),
        icon: 'delete',
        tone: 'delete',
        destructive: true,
        disabled,
        onClick: () => setDeleting(receipt),
      },
    ];
  };

  const current = loaded && loaded.filter === filter && loaded.page === page && loaded.searchKey === searchKey ? loaded : null;
  const items = current?.items ?? [];
  const rows = [...selected.values()];
  const allSelected = items.length > 0 && items.every((r) => selected.has(r.id));
  const countOf = (option: Filter) =>
    option === 'all'
      ? EMAIL_RECEIPT_STATUSES.reduce((sum, status) => sum + (counts?.[status] ?? 0), 0)
      : (counts?.[option] ?? 0);
  const total = counts === null ? null : countOf(filter);
  const filters: Filter[] = [
    'all',
    ...EMAIL_RECEIPT_STATUSES.filter((s) => s === filter || s === 'review' || countOf(s) > 0),
  ];
  const approvable = rows.filter(isBulkApprovable);
  const ids = { ids: rows.map((r) => r.id) };

  const toggle = (receipt: EmailReceiptListItem) => {
    const next = new Map(selected);
    if (next.has(receipt.id)) next.delete(receipt.id);
    else next.set(receipt.id, receipt);
    setSelected(next);
  };
  const toggleAll = () => {
    const next = new Map(selected);
    for (const receipt of items) {
      if (allSelected) next.delete(receipt.id);
      else next.set(receipt.id, receipt);
    }
    setSelected(next);
  };

  const filterLabel = (option: Filter) => {
    const label = tr(`filter.${option}`);
    if (counts === null) return label;
    return tr('filter.option', { label, count: formatNumber(countOf(option), 0) });
  };

  let body;
  if (current === null) body = <LoadingSpinner text={tr('loading')} />;
  else if (current.items === null) {
    body = (
      <div role="alert">
        <EmptyState
          icon={<ExclamationTriangleIcon />}
          title={tr('error.title')}
          description={tr('error.body')}
          action={<Button onClick={() => void reload()}>{tr('error.retry')}</Button>}
        />
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        icon={<ShoppingBagIcon />}
        title={receiptSearch.active ? tr('empty.searchTitle') : t('emptyTitle')}
        description={
          receiptSearch.active ? tr('empty.searchBody') : filter === 'all' ? t('emptyBody') : t('emptyFiltered')
        }
      />
    );
  } else {
    body = (
      <ReceiptListTable
        items={items}
        subjectHeading={t('purchaseColumn')}
        maxInline={4}
        isChecked={(r) => selected.has(r.id)}
        allSelected={allSelected}
        someSelected={!allSelected && items.some((r) => selected.has(r.id))}
        selectionDisabled={locked}
        onToggle={toggle}
        onToggleAll={toggleAll}
        actionsFor={actionsFor}
      />
    );
  }

  return (
    <section aria-labelledby="purchase-review-heading" className="space-y-3">
      <div>
        <h2 id="purchase-review-heading" className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          {t('heading')}
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('description')}</p>
      </div>
      <ReceiptSearchBar
        input={receiptSearch.input}
        onChange={receiptSearch.change}
        onClear={receiptSearch.clear}
        canClear={receiptSearch.hasInput}
        rangeBackwards={receiptSearch.rangeBackwards}
      />
      <div role="group" aria-label={tr('filter.label')} className={`${SEGMENTED_GROUP_CLASS} max-w-full flex-wrap`}>
        {filters.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={filter === option}
            onClick={() => {
              setFilter(option);
              setPage(1);
              clear();
            }}
            className={segmentClass(filter === option)}
          >
            {filterLabel(option)}
          </button>
        ))}
      </div>

      {rows.length > 0 && (
        <Card padding="sm" className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t('selected', { count: rows.length })}
          </span>
          {approvable.length > 0 && (
            <Button
              size="sm"
              disabled={locked}
              onClick={() =>
                processing.offerApproval({
                  requestIds: approvable.flatMap((r) => (r.aiReviewRequestId ? [r.aiReviewRequestId] : [])),
                  trades: 0,
                })
              }
            >
              {t('approve')}
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={locked} onClick={() => bulk.ask('ignore', ids, rows.length)}>
            {t('ignore')}
          </Button>
          <Button size="sm" variant="outline" disabled={locked} onClick={() => bulk.ask('delete', ids, rows.length)}>
            {tc('delete')}
          </Button>
          <Button size="sm" variant="ghost" disabled={locked} onClick={clear}>
            {t('clear')}
          </Button>
        </Card>
      )}

      <Card className="overflow-hidden">{body}</Card>

      {total !== null && total > PAGE_SIZE && (
        <ListBottomPager
          currentPage={page}
          totalPages={Math.ceil(total / PAGE_SIZE)}
          totalItems={total}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          itemName={tr('pager.itemName')}
          totalLabel={tr('pager.total', { count: total })}
        />
      )}

      {detailId !== null && (
        <EmailReceiptDetailDialog
          key={detailId}
          receiptId={detailId}
          categoryLabels={categoryLabels}
          onClose={() => setDetailId(null)}
          onOpenReceipt={setDetailId}
          onChanged={() => void reload()}
          title={t('detailTitle')}
        />
      )}

      {splitting !== null && (
        <SplitPurchaseDialog
          key={splitting.id}
          receiptId={splitting.id}
          onClose={() => setSplitting(null)}
          onSplit={() => {
            setSplitting(null);
            clear();
            void reload();
          }}
        />
      )}

      <BulkConfirmDialog
        request={bulk.request}
        running={bulk.running}
        onConfirm={() => void bulk.confirm()}
        onCancel={bulk.cancel}
      />

      <ConfirmDialog
        isOpen={processing.approval !== null}
        title={tr('bulkDialog.approve.title')}
        message={
          processing.approval === null
            ? ''
            : tr('bulkDialog.approve.message', { count: processing.approval.requestIds.length })
        }
        confirmLabel={tr('bulkDialog.approve.confirm')}
        variant="info"
        onConfirm={() => void processing.confirmApproval()}
        onCancel={processing.cancelApproval}
      />

      <ConfirmDialog
        isOpen={deleting !== null}
        title={tr('deleteDialog.title')}
        message={t('deleteMessage', { subject: deleting?.subject ?? '' })}
        confirmLabel={tc('delete')}
        variant="danger"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const receipt = deleting;
          setDeleting(null);
          if (receipt) {
            void run(
              receipt,
              () => emailReceiptsApi.receipts.remove(receipt.id),
              tr('toasts.deleted'),
              tr('toasts.deleteFailed'),
            );
          }
        }}
      />
    </section>
  );
}
