"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TABLE_BODY_CLASS } from "@/components/ui/Table";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { getErrorMessage } from "@/lib/errors";
import { transactionsApi, type DuplicateCandidate } from "@/lib/transactions";

interface MergeDuplicatesModalProps {
  transactionId: string;
  onClose: () => void;
  onMerged: () => void;
}

/**
 * Lines within five days of the kept row, closest first (the server ranks them
 * by amount, date, then payee). The closest one takes focus; nothing is ticked
 * until the reader ticks it, because a ticked line is deleted.
 */
export function MergeDuplicatesModal({
  transactionId,
  onClose,
  onMerged,
}: MergeDuplicatesModalProps) {
  const t = useTranslations("transactions");
  const tc = useTranslations("common");
  const { formatDate } = useDateFormat();
  const { formatCurrency } = useNumberFormat();
  const [rows, setRows] = useState<DuplicateCandidate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const closestRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let stale = false;
    transactionsApi
      .duplicateCandidates(transactionId)
      .then((found) => {
        if (!stale) setRows(found);
      })
      .catch(() => {
        if (!stale) setFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [transactionId]);

  useEffect(() => {
    closestRef.current?.focus();
  }, [rows]);

  const toggle = (id: string) =>
    setTicked((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );

  const merge = async () => {
    setSaving(true);
    try {
      const { merged } = await transactionsApi.mergeDuplicates(
        transactionId,
        ticked,
      );
      toast.success(t("list.merge.done", { count: merged }));
      onMerged();
    } catch (error) {
      toast.error(getErrorMessage(error, t("list.merge.error")));
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      maxWidth="2xl"
      pushHistory
      title={t("list.merge.title")}
      padding="md"
    >
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
        {t("list.merge.help")}
      </p>
      {failed && (
        <p className="mt-3 text-sm text-red-600">{t("list.merge.loadError")}</p>
      )}
      {rows && rows.length === 0 && (
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          {t("list.merge.none")}
        </p>
      )}
      {rows && rows.length > 0 && (
        <ul className={`mt-3 ${TABLE_BODY_CLASS}`}>
          {rows.map((row, index) => (
            <li key={row.id}>
              <label
                className={`flex items-center gap-3 px-2 py-2 text-sm cursor-pointer text-gray-900 dark:text-gray-100 ${index === 0 ? "bg-blue-50 dark:bg-blue-900/20" : ""}`}
              >
                <input
                  ref={index === 0 ? closestRef : undefined}
                  type="checkbox"
                  checked={ticked.includes(row.id)}
                  onChange={() => toggle(row.id)}
                />
                <span className="whitespace-nowrap">
                  {formatDate(row.date)}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {[row.payeeName, row.categoryName, row.description]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="whitespace-nowrap font-medium">
                  {formatCurrency(row.amount, row.currencyCode)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onClose}>
          {tc("cancel")}
        </Button>
        <Button
          size="sm"
          onClick={() => void merge()}
          disabled={saving || ticked.length === 0}
        >
          {t("list.merge.confirm", { count: ticked.length })}
        </Button>
      </div>
    </Modal>
  );
}
