"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { PartialTotal } from "@/components/ui/PartialTotal";
import type { pageTotals } from "./register-style-data";
import { HIDEABLE_COLUMNS } from "@/lib/hidden-columns";
import {
  REGISTER_COLUMN_ORDER,
  registerColumnClass,
  type RegisterColumnId,
} from "./register-columns";

const HIDEABLE: readonly string[] = HIDEABLE_COLUMNS.transactions;

export interface AmountSubtotalFootProps {
  /** The page's net (`pageTotals(...).net`), in the currency it names. */
  totals: ReturnType<typeof pageTotals>;
  cellPadding: string;
  selectionMode: boolean | undefined;
  isSingleAccountView: boolean;
  showFxColumns: boolean;
  showRunningBalance: boolean;
  /** The table's hidden set: the reader's own hidden columns. */
  hidden: ReadonlySet<string>;
}

/**
 * The standard register's subtotal row: the net of the rows on this page,
 * under the Amount column. One cell per column the header draws, walked from
 * `REGISTER_COLUMN_ORDER` with each column's own tier class (never a colSpan,
 * see FolioRegisterFoot), so the subtotal sits under the same column it sums.
 *
 * The figure is the current page only, not the filtered result: the register
 * is paged and the filtered total would need its own server aggregate. Rows in
 * more than one currency are converted at the reporting currency; a row without
 * a rate makes the figure a partial total, which `PartialTotal` marks.
 */
export function AmountSubtotalFoot({
  totals,
  cellPadding,
  selectionMode,
  isSingleAccountView,
  showFxColumns,
  showRunningBalance,
  hidden,
}: AmountSubtotalFootProps) {
  const t = useTranslations("transactions");
  const { formatCurrency } = useNumberFormat();

  // Mirrors the header's columns: the header draws each one from the same
  // conditions, so the subtotal row has one cell per header cell.
  const drawn = (id: RegisterColumnId): boolean => {
    if (id === "paidCurrency" || id === "paidAmount" || id === "feePaid")
      return showFxColumns;
    if (id === "account") return !isSingleAccountView;
    if (id === "balance") return showRunningBalance;
    return !HIDEABLE.includes(id) || !hidden.has(id);
  };

  const cell = (id: RegisterColumnId) => {
    switch (id) {
      case "payee":
        return (
          <td key={id} className={cellPadding}>
            {t("list.folio.entriesShown", { count: totals.count })}
          </td>
        );
      case "amount":
        return (
          <td
            key={id}
            className={`${cellPadding} ui-register-money text-right`}
          >
            <PartialTotal total={totals.net} displayCurrency={totals.currency}>
              {totals.net.value > 0 ? "+" : totals.net.value < 0 ? "-" : ""}
              {formatCurrency(Math.abs(totals.net.value), totals.currency)}
            </PartialTotal>
          </td>
        );
      default:
        return (
          <td
            key={id}
            className={`${cellPadding} ${registerColumnClass(id)}`}
          />
        );
    }
  };

  return (
    <tfoot>
      <tr className="ui-register-foot">
        {selectionMode && <td className={cellPadding} />}
        {REGISTER_COLUMN_ORDER.filter(drawn).map(cell)}
      </tr>
    </tfoot>
  );
}
