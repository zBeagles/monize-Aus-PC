"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Combobox } from "@/components/ui/Combobox";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { categoriesApi } from "@/lib/categories";
import { payeesApi } from "@/lib/payees";
import { buildCategoryPickerOptions } from "@/lib/categoryUtils";
import { getErrorMessage } from "@/lib/errors";
import type {
  EmailReceiptCurrentTransaction,
  EmailReceiptProposedChange,
} from "@/types/email-receipts";

/** The three fields a person may change before the proposal is approved. */
export interface ProposedChangeEdit {
  categoryName: string;
  payeeName: string;
  description: string;
  referenceNumber: string;
  /** The tags the proposal adds, in the order typed. */
  tagNames: string[];
}

interface ProposedChangeViewProps {
  current: EmailReceiptCurrentTransaction;
  change: EmailReceiptProposedChange;
  /** When given, the payee, description and Ref # of "If approved" can be changed here. */
  onSave?: (edit: ProposedChangeEdit) => Promise<void>;
}

/**
 * The matched transaction as it is now, beside what it will be if the open
 * proposal is approved. A field the proposal does not set reads "No change",
 * so nothing is shown as changing that will not. With `onSave`, the three
 * fields the person may change are inputs under "If approved".
 */
export function ProposedChangeView({
  current,
  change,
  onSave,
}: ProposedChangeViewProps) {
  const t = useTranslations("emailReceipts.detail.proposedChange");
  const { formatCurrency } = useNumberFormat();
  const [draft, setDraft] = useState<Omit<ProposedChangeEdit, "tagNames">>({
    categoryName: change.categoryName ?? "",
    payeeName: change.payeeName ?? "",
    description: change.description ?? "",
    referenceNumber: change.referenceNumber ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tagsText, setTagsText] = useState(change.tagNames.join(", "));
  const [payeeOptions, setPayeeOptions] = useState<{ value: string; label: string }[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const editable = onSave !== undefined;
  const categoryEditable = editable && !change.splits;

  // The payees offered are the person's active payees; a typed name is taken
  // as it is, and the payee is created on approval when it does not exist.
  useEffect(() => {
    if (!editable) return;
    let active = true;
    payeesApi
      .getAll("active")
      .then((all) => {
        if (active) setPayeeOptions(all.map((payee) => ({ value: payee.name, label: payee.name })));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [editable]);

  // The categories offered are the person's own, by their path ("Food:Groceries"),
  // which is the name the proposal and the server resolve.
  useEffect(() => {
    if (!categoryEditable) return;
    let active = true;
    categoriesApi
      .getAll()
      .then((all) => {
        if (active) {
          setCategoryOptions(
            buildCategoryPickerOptions(all, "category", (category, label) => ({
              value: label,
              label,
            })),
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [categoryEditable]);

  const none = t("none");
  const noChange = t("noChange");
  const splits = change.splits;
  const currentSplits = current.splits;
  // Approval only adds tags: what the transaction keeps plus what the proposal adds.
  const tagsAfter = Array.from(
    new Set([...current.tagNames, ...change.tagNames]),
  );
  const parsedTags = tagsText
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const tagsDirty = tagsText.trim() !== change.tagNames.join(", ");
  const dirty =
    tagsDirty ||
    draft.categoryName !== (change.categoryName ?? "") ||
    draft.payeeName !== (change.payeeName ?? "") ||
    draft.description !== (change.description ?? "") ||
    draft.referenceNumber !== (change.referenceNumber ?? "");

  const handleSave = async () => {
    if (!onSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...draft, tagNames: parsedTags });
    } catch (err) {
      setError(getErrorMessage(err, t("saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  type EditKey = keyof Omit<ProposedChangeEdit, "tagNames">;
  const rows: {
    label: string;
    now: string;
    after: string | null;
    edit?: { key: EditKey; aria: string };
  }[] = [
    {
      label: t("payee"),
      now: current.payeeName ?? none,
      after: change.payeeName,
      edit: { key: "payeeName", aria: t("editPayee") },
    },
    {
      label: t("category"),
      now: currentSplits
        ? t("splitLines", { count: currentSplits.length })
        : (current.categoryName ?? none),
      after: splits ? "" : change.categoryName,
      // A split proposal keeps its lines: the category is typed only for a single category.
      edit: splits
        ? undefined
        : { key: "categoryName", aria: t("editCategory") },
    },
    {
      label: t("description"),
      now: current.description ?? none,
      after: change.description,
      edit: { key: "description", aria: t("editDescription") },
    },
    {
      label: t("reference"),
      now: current.referenceNumber ?? none,
      after: change.referenceNumber,
      edit: { key: "referenceNumber", aria: t("editReference") },
    },
    {
      label: t("tags"),
      now: current.tagNames.length > 0 ? current.tagNames.join(", ") : none,
      after: change.tagNames.length > 0 ? tagsAfter.join(", ") : null,
    },
  ];

  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {editable ? t("editHelp") : t("intro")}
      </p>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-gray-500 dark:text-gray-400">
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("field")}
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("now")}
            </th>
            <th scope="col" className="py-1 font-medium">
              {t("ifApproved")}
            </th>
          </tr>
        </thead>
        <tbody className="text-gray-900 dark:text-gray-100">
          <tr className="align-top">
            <th
              scope="row"
              className="py-1 pr-3 font-normal text-gray-500 dark:text-gray-400"
            >
              {t("amount")}
            </th>
            <td className="py-1 pr-3">
              {formatCurrency(current.amount, current.currencyCode)}
            </td>
            <td className="py-1 text-gray-500 dark:text-gray-400">
              {t("amountUnchanged")}
            </td>
          </tr>
          {rows.map((row) => (
            <tr key={row.label} className="align-top">
              <th
                scope="row"
                className="py-1 pr-3 font-normal text-gray-500 dark:text-gray-400"
              >
                {row.label}
              </th>
              <td className="py-1 pr-3">
                {row.label === t("category") && currentSplits ? (
                  <>
                    <span>{row.now}</span>
                    <ul className="mt-0.5 space-y-0.5">
                      {currentSplits.map((line, index) => (
                        <li key={`now-${line.categoryName ?? "none"}-${index}`}>
                          {t("splitLine", {
                            category: line.categoryName ?? none,
                            amount: formatCurrency(
                              line.amount,
                              current.currencyCode,
                            ),
                          })}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  row.now
                )}
              </td>
              <td className="py-1">
                {row.label === t("payee") && editable ? (
                  <Combobox
                    aria-label={t("editPayee")}
                    placeholder={t("selectOrCreatePayee")}
                    options={payeeOptions}
                    value={draft.payeeName}
                    onChange={(value, label) =>
                      setDraft((prev) => ({ ...prev, payeeName: value || label }))
                    }
                    onCreateNew={(name) => setDraft((prev) => ({ ...prev, payeeName: name }))}
                    allowCustomValue
                    usePortal
                  />
                ) : row.label === t("tags") && editable ? (
                  <input
                    type="text"
                    aria-label={t("editTags")}
                    value={tagsText}
                    onChange={(event) => setTagsText(event.target.value)}
                    className="w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                  />
                ) : row.label === t("category") && categoryEditable ? (
                  <Combobox
                    aria-label={t("editCategory")}
                    placeholder={t("selectOrCreateCategory")}
                    options={categoryOptions}
                    value={draft.categoryName}
                    onChange={(value, label) =>
                      setDraft((prev) => ({
                        ...prev,
                        categoryName: value || label,
                      }))
                    }
                    onCreateNew={(name) =>
                      setDraft((prev) => ({ ...prev, categoryName: name }))
                    }
                    allowCustomValue
                    usePortal
                  />
                ) : row.edit && editable ? (
                  <input
                    type="text"
                    aria-label={row.edit.aria}
                    value={draft[row.edit.key]}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        [row.edit!.key]: event.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
                  />
                ) : row.label === t("category") && splits ? (
                  <>
                    <span>{t("splitLines", { count: splits.length })}</span>
                    <ul className="mt-0.5 space-y-0.5">
                      {splits.map((line, index) => (
                        <li key={`${line.categoryName}-${index}`}>
                          {t("splitLine", {
                            category: line.categoryName,
                            amount: formatCurrency(
                              line.amount,
                              current.currencyCode,
                            ),
                          })}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : row.after === null ? (
                  <span className="text-gray-500 dark:text-gray-400">
                    {noChange}
                  </span>
                ) : (
                  row.after
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!dirty || saving}
            className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? t("saving") : t("save")}
          </button>
          {error && (
            <span
              role="alert"
              className="text-sm text-red-600 dark:text-red-400"
            >
              {error}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
