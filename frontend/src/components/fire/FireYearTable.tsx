"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { useDateFormat } from "@/hooks/useDateFormat";
import { CARD_CLASS } from "@/components/ui/Card";
import { HOVER_ROW_ON_CARD } from "@/components/ui/Card";
import {
  INTERACTIVE_ROW_FOCUS_CLASS,
  activateOnKey,
} from "@/components/ui/interactive-row";
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from "@/components/ui/Table";
import { useRowPress } from "@/hooks/useRowPress";
import { FireYearDetail } from "./FireYearDetail";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { sumMoney } from "@/lib/format";
import type { FireAdjustment, FireProjection, FireYearRow } from "@/types/fire";

interface FireYearTableProps {
  projection: FireProjection;
  /** The dated changes the projection was computed with, for their sub-columns. */
  adjustments: FireAdjustment[];
  /** The people's names, for the year detail's columns. */
  names?: string[];
  /** The inflation rate the projection took off, to show amounts before it. */
  inflationRate?: number;
  /** Asks the server for the projection again. */
  onRefresh?: () => void;
  /** When the projection on screen was worked out, an ISO instant. */
  refreshedAt?: string | null;
  /** True while a newer projection is being worked out. */
  refreshing?: boolean;
}

/** The largest and smallest font the table steps between to fit its card, in px. */
const FONT_MAX_PX = 14;
const FONT_MIN_PX = 10;

/**
 * Steps the table's font down from `FONT_MAX_PX` until it fits its container's
 * width, so large figures shrink rather than scroll; below `FONT_MIN_PX` the
 * container scrolls instead. Writes a CSS variable on the container directly,
 * re-run whenever the container resizes or `deps` change.
 */
function useFitFont(deps: readonly unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const fit = () => {
      const table = box.querySelector("table");
      if (!table) return;
      for (let px = FONT_MAX_PX; px >= FONT_MIN_PX; px--) {
        box.style.setProperty("--fire-table-font", `${px}px`);
        if (table.scrollWidth <= box.clientWidth) break;
      }
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/**
 * The table's cells take their font from `--fire-table-font` (`useFitFont`)
 * with tighter padding; the header row stays in view while the box scrolls, so
 * its horizontal scroll bar is never below the screen.
 */
const FIT_BOX_CLASS =
  "mt-4 max-h-[75vh] overflow-auto [&_td]:text-[length:var(--fire-table-font)] [&_th]:text-[length:var(--fire-table-font)] [&_td]:px-2 [&_th]:px-2 [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-white dark:[&_thead_th]:bg-gray-800";

/** The table's columns, which an open year's detail row spans. */
/** Columns in a year's row, not counting the changes column. */
const BASE_COLUMN_COUNT = 15;

/**
 * The workings, one row per year, folded away until asked for. A year opens
 * into its full detail directly beneath it and closes again on a second click.
 */
export function FireYearTable({
  projection,
  adjustments,
  names = [],
  inflationRate = 0,
  onRefresh,
  refreshedAt = null,
  refreshing = false,
}: FireYearTableProps) {
  const t = useTranslations("fire.table");
  const { formatCurrency } = useNumberFormat();
  const { formatDateTime } = useDateFormat();
  const [open, setOpen] = useState(false);
  // Every figure is in today's dollars; this shows them grown by inflation to
  // the year they fall in instead.
  const [beforeInflation, setBeforeInflation] = useState(false);
  const startYear = projection.summary.startYear;
  const scaleFor = (year: number) =>
    beforeInflation ? Math.pow(1 + inflationRate, year - startYear) : 1;
  // Several years can be open at once; each closes on its own.
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const toggle = (r: FireYearRow) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(r.year)) next.delete(r.year);
      else next.add(r.year);
      return next;
    });
  const { getRowHandlers } = useRowPress({
    onClick: toggle,
    onOpenActions: toggle,
  });
  const fitRef = useFitFont([open, expanded, projection, beforeInflation]);
  // An open year's detail heading row sticks just under this table's own
  // heading row, so its height is measured to keep the two from overlapping.
  const headRef = useRef<HTMLTableSectionElement>(null);
  const [headHeight, setHeadHeight] = useState(0);
  useEffect(() => {
    const head = headRef.current;
    if (!head || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setHeadHeight(head.offsetHeight));
    observer.observe(head);
    return () => observer.disconnect();
  }, [open]);
  // From the first year spending could not be funded, the phase reads
  // Unfunded instead of the phase the household is nominally in.
  const fundsRunOutYear = projection.summary.fundsRunOutYear;
  const isUnfunded = (r: FireYearRow) =>
    fundsRunOutYear !== null && r.year >= fundsRunOutYear;
  // The changes column only appears once there is a change to total.
  const hasChanges = adjustments.length > 0;
  // So does the Age Pension's, once a year pays any.
  const hasPension = projection.summary.agePensionFromYear !== null;
  const columnCount =
    BASE_COLUMN_COUNT + (hasChanges ? 1 : 0) + (hasPension ? 1 : 0);
  // The year's changes over time as one net figure: extra salary or income
  // adds, extra spending subtracts. Blank when no change applies that year.
  const changesTotal = (r: FireYearRow): string => {
    const applying = r.adjustmentAmounts.flatMap((amount, i) =>
      amount === null
        ? []
        : [adjustments[i]?.kind === "EXPENSE" ? -amount : amount],
    );
    return applying.length === 0
      ? ""
      : formatCurrency(sumMoney(applying) * scaleFor(r.year));
  };

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          {t("title")}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <>
              <span
                className="text-xs text-gray-500 dark:text-gray-400"
                role="status"
              >
                {refreshing
                  ? t("refreshing")
                  : refreshedAt
                    ? t("lastRefreshed", { time: formatDateTime(refreshedAt) })
                    : ""}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                isLoading={refreshing}
              >
                {t("refresh")}
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
          >
            {open ? t("hide") : t("show")}
          </Button>
        </div>
      </div>
      {open && (
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          {t("selectHelp")}
        </p>
      )}
      {open && (
        <div className="mt-2 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <ToggleSwitch
            checked={beforeInflation}
            onChange={setBeforeInflation}
            label={t("beforeInflation")}
          />
          <span aria-hidden="true">{t("beforeInflation")}</span>
        </div>
      )}
      {open && (
        <div
          ref={fitRef}
          className={FIT_BOX_CLASS}
          style={{ "--fire-table-font": `${FONT_MAX_PX}px` } as CSSProperties}
        >
          <table className={TABLE_CLASS}>
            <thead ref={headRef}>
              <tr>
                <Th>{t("columns.year")}</Th>
                <Th>{t("columns.age")}</Th>
                <Th>{t("columns.phase")}</Th>
                <Th align="right">{t("columns.salary")}</Th>
                <Th align="right">{t("columns.otherIncome")}</Th>
                {hasPension && <Th align="right">{t("columns.agePension")}</Th>}
                <Th align="right">{t("columns.incomeTax")}</Th>
                <Th align="right">{t("columns.investmentGrowth")}</Th>
                <Th align="right">{t("columns.investmentTax")}</Th>
                <Th align="right">{t("columns.superGrowth")}</Th>
                <Th align="right">{t("columns.spending")}</Th>
                {hasChanges && <Th align="right">{t("columns.changes")}</Th>}
                <Th align="right">{t("columns.nonSuper")}</Th>
                <Th align="right">{t("columns.super")}</Th>
                <Th align="right">{t("columns.bridgeRequired")}</Th>
                <Th align="right">{t("columns.superRequired")}</Th>
                <Th align="right">{t("columns.shortfall")}</Th>
              </tr>
            </thead>
            <tbody className={TABLE_BODY_CLASS}>
              {projection.years.map((r) => {
                const isOpen = expanded.has(r.year);
                const scale = scaleFor(r.year);
                const money = (v: number) => formatCurrency(v * scale);
                return (
                  <Fragment key={r.year}>
                    <tr
                      {...getRowHandlers(r)}
                      tabIndex={0}
                      aria-expanded={isOpen}
                      aria-label={t(isOpen ? "collapseYear" : "expandYear", {
                        year: String(r.year),
                      })}
                      onKeyDown={activateOnKey(() => toggle(r))}
                      className={`cursor-pointer ${HOVER_ROW_ON_CARD} ${INTERACTIVE_ROW_FOCUS_CLASS}`}
                    >
                      <Td>
                        <span className="inline-flex items-center gap-1">
                          <ChevronRightIcon
                            aria-hidden="true"
                            className={`h-4 w-4 transition-transform motion-reduce:transition-none ${
                              isOpen ? "rotate-90" : ""
                            }`}
                          />
                          {r.year}
                        </span>
                      </Td>
                      <Td>{r.ages.join(t("ageSeparator"))}</Td>
                      <Td>
                        {isUnfunded(r) ? (
                          <Badge variant="red">{t("phases.UNFUNDED")}</Badge>
                        ) : (
                          <Badge
                            variant={
                              r.phase === "WORKING"
                                ? "blue"
                                : r.phase === "BRIDGING"
                                  ? "amber"
                                  : "green"
                            }
                          >
                            {t(`phases.${r.phase}`)}
                          </Badge>
                        )}
                      </Td>
                      <Td align="right">{money(r.salary)}</Td>
                      <Td align="right">{money(r.otherIncome)}</Td>
                      {hasPension && (
                        <Td align="right">{money(r.agePension)}</Td>
                      )}
                      <Td align="right">{money(r.incomeTax)}</Td>
                      <Td align="right">{money(r.investmentGrowth)}</Td>
                      <Td align="right">{money(r.investmentTax)}</Td>
                      <Td align="right">{money(r.superGrowth)}</Td>
                      <Td align="right">
                        {money(r.expenses + r.mortgageRepayment)}
                      </Td>
                      {hasChanges && <Td align="right">{changesTotal(r)}</Td>}
                      <Td align="right">{money(r.nonSuperStart)}</Td>
                      <Td align="right">{money(r.superStart)}</Td>
                      <Td align="right">{money(r.bridgeRequired)}</Td>
                      <Td align="right">{money(r.superRequired)}</Td>
                      <Td align="right">
                        {r.shortfall === 0 ? t("none") : money(r.shortfall)}
                      </Td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <Td
                          colSpan={columnCount}
                          className="bg-gray-50 dark:bg-gray-900/40"
                        >
                          <FireYearDetail
                            row={r}
                            names={names}
                            scale={scale}
                            stickyTop={headHeight}
                          />
                        </Td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
