'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { emailReceiptsApi } from '@/lib/email-receipts-api';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { sumMoney } from '@/lib/format';
import type { EmailReceiptDetail, ParsedReceiptItem } from '@/types/email-receipts';

const logger = createLogger('SplitPurchase');

/** Item amounts arrive as whole 1/10000 units. */
const UNITS_PER_MONEY = 10_000;

interface Props {
  receiptId: string;
  onClose: () => void;
  onSplit: () => void;
}

/** Tick the items of an order that one transaction paid; they become their own purchase. */
export function SplitPurchaseDialog({ receiptId, onClose, onSplit }: Props) {
  const t = useTranslations('import.purchaseReview');
  const tc = useTranslations('common');
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const [others, setOthers] = useState<NonNullable<EmailReceiptDetail['otherPartLines']>>([]);
  const [reading, setReading] = useState<{ items: ParsedReceiptItem[]; currency: string } | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    emailReceiptsApi.receipts
      .get(receiptId)
      .then((detail) => {
        const parsed = detail.parsed as unknown as { items: ParsedReceiptItem[]; currency: string };
        if (!live) return;
        setReading(parsed);
        setOthers(detail.otherPartLines ?? []);
      })
      .catch((error) => {
        if (!live) return;
        logger.error(error);
        toast.error(getErrorMessage(error, t('splitLoadFailed')));
        onClose();
      });
    return () => {
      live = false;
    };
    // Read once per purchase: the dialog is keyed on it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiptId]);

  const money = (items: ParsedReceiptItem[]) =>
    formatCurrency(
      sumMoney(items.map((item) => Number(item.amount) / UNITS_PER_MONEY)),
      reading?.currency,
    );
  const toggle = (index: number) => {
    const next = new Set(chosen);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setChosen(next);
  };

  const split = async () => {
    setSaving(true);
    try {
      await emailReceiptsApi.receipts.split(receiptId, [...chosen]);
      toast.success(t('splitDone'));
      onSplit();
    } catch (error) {
      logger.error(error);
      toast.error(getErrorMessage(error, t('splitFailed')));
      setSaving(false);
    }
  };

  const items = reading?.items ?? [];
  const valid = chosen.size > 0 && chosen.size < items.length;

  return (
    <Modal isOpen onClose={saving ? undefined : onClose} title={t('splitTitle')} maxWidth="lg" padding="md">
      {reading === null ? (
        <LoadingSpinner />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('splitIntro')}</p>
          <ul className="space-y-2">
            {items.map((item, index) => (
              <li key={index}>
                <label className="flex items-start gap-2 text-sm text-gray-900 dark:text-gray-100">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={chosen.has(index)}
                    disabled={saving}
                    onChange={() => toggle(index)}
                  />
                  <span className="flex-1 break-words">{item.name}</span>
                  <span className="whitespace-nowrap tabular-nums">{money([item])}</span>
                </label>
              </li>
            ))}
            {others.map((line, index) => (
              <li key={`other-${index}`} className="flex items-start gap-2 text-sm text-gray-400 dark:text-gray-500">
                <input type="checkbox" className="mt-1" disabled checked={false} readOnly aria-label={line.name} />
                <span className="flex-1 break-words">
                  {line.name}
                  <span className="block text-xs">
                    {line.transaction
                      ? t('splitOnTransaction', {
                          date: formatDate(line.transaction.date),
                          amount: formatCurrency(line.transaction.amount, line.transaction.currencyCode),
                        })
                      : t('splitInOtherPart')}
                  </span>
                </span>
                <span className="whitespace-nowrap tabular-nums">
                  {formatCurrency(line.amount / UNITS_PER_MONEY, reading.currency)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t('splitTotal', {
              selected: money(items.filter((_, i) => chosen.has(i))),
              rest: money(items.filter((_, i) => !chosen.has(i))),
            })}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={saving} onClick={onClose}>
              {tc('cancel')}
            </Button>
            <Button disabled={!valid || saving} onClick={() => void split()}>
              {t('splitConfirm')}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
