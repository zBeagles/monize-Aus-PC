"use client";

import { useTranslations } from "next-intl";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import type {
  EmailReceiptCurrentTransaction,
  EmailReceiptProposedChange,
} from "@/types/email-receipts";

interface ProposedChangeViewProps {
  current: EmailReceiptCurrentTransaction;
  change: EmailReceiptProposedChange;
}

/**
 * The matched transaction as it is now, beside what it will be if the open
 * proposal is approved. A field the proposal does not set reads "No change",
 * so nothing is shown as changing that will not.
 */
export function ProposedChangeView({
  current,
  change,
}: ProposedChangeViewProps) {
  const t = useTranslations("emailReceipts.detail.proposedChange");
  const { formatCurrency } = useNumberFormat();

  const none = t("none");
  const noChange = t("noChange");
  const splits = change.splits;
  const currentSplits = current.splits;
  // Approval only adds tags: what the transaction keeps plus what the proposal adds.
  const tagsAfter = Array.from(
    new Set([...current.tagNames, ...change.tagNames]),
  );

  const rows: { label: string; now: string; after: string | null }[] = [
    {
      label: t("payee"),
      now: current.payeeName ?? none,
      after: change.payeeName,
    },
    {
      label: t("category"),
      now: currentSplits
        ? t("splitLines", { count: currentSplits.length })
        : (current.categoryName ?? none),
      after: splits ? "" : change.categoryName,
    },
    {
      label: t("description"),
      now: current.description ?? none,
      after: change.description,
    },
    {
      label: t("reference"),
      now: current.referenceNumber ?? none,
      after: change.referenceNumber,
    },
    {
      label: t("tags"),
      now: current.tagNames.length > 0 ? current.tagNames.join(", ") : none,
      after: change.tagNames.length > 0 ? tagsAfter.join(", ") : null,
    },
  ];

  return (
    <div className="space-y-2">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t("intro")}</p>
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
                {row.label === t("category") && splits ? (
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
    </div>
  );
}
