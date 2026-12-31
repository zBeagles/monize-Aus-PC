"use client";

import { useTranslations } from "next-intl";
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from "@/components/ui/Table";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { sumMoney } from "@/lib/format";
import type { FirePersonYear, FireYearRow } from "@/types/fire";

interface FireYearDetailProps {
  /**
   * Pixels from the top of the scrolling box where the item heading row sticks:
   * the year table's own heading row, which stays in view above it.
   */
  stickyTop?: number;
  row: FireYearRow;
  /** The people's names, in input order; a column each when there are two. */
  names?: string[];
  /**
   * Multiplies every amount: 1 shows today's dollars, a year's inflation
   * factor shows the amount before inflation is taken off.
   */
  scale?: number;
}

/** A line's amount: a money figure (with each person's part) or a text answer. */
type Amount =
  | { kind: "money"; total: number; parts: number[] | null }
  | { kind: "text"; text: string };

interface Line {
  key: string;
  label: string;
  amount: Amount;
}

interface Group {
  key: string;
  title: string;
  lines: Line[];
  /** The group's total, shown last in bold. */
  subtotal?: Line;
}

/**
 * Every working the projection used for one year, in the order it is worked
 * out: taxable income (with the investment income paid out), other and
 * investments outside super, taxes, expenses and super, each with its subtotal,
 * then the FIRE test. The salary, income and spending a change moved are
 * split into the base figure and the change, as the server reports them. With
 * two people each has a column, and the last column is the household total.
 */
export function FireYearDetail({
  row,
  names = [],
  scale = 1,
  stickyTop = 0,
}: FireYearDetailProps) {
  const t = useTranslations("fire.detail");
  const { formatCurrency } = useNumberFormat();
  const people = row.people ?? [];
  const perPerson = people.length > 1;
  const money = (v: number) => formatCurrency(v * scale);
  const yesNo = (ok: boolean) => (ok ? t("yes") : t("no"));

  /** A money line whose parts are each person's figure, read by `pick`. */
  const personal = (
    key: string,
    pick: (p: FirePersonYear) => number,
    total: number,
  ): Line => ({
    key,
    label: t(`lines.${key}`),
    amount: { kind: "money", total, parts: people.map(pick) },
  });
  /** A money line that is the household's alone (spending, the mortgage, the test). */
  const household = (key: string, total: number): Line => ({
    key,
    label: t(`lines.${key}`),
    amount: { kind: "money", total, parts: null },
  });
  const text = (key: string, value: string): Line => ({
    key,
    label: t(`lines.${key}`),
    amount: { kind: "text", text: value },
  });
  /** The sum of `lines`, per person where every line has a part. */
  const subtotalOf = (lines: Line[], key = "subtotal"): Line => {
    const amounts = lines.flatMap((l) =>
      l.amount.kind === "money" ? [l.amount] : [],
    );
    const allPersonal = amounts.every((a) => a.parts !== null);
    return {
      key,
      label: t(`lines.${key}`),
      amount: {
        kind: "money",
        total: sumMoney(amounts.map((a) => a.total)),
        parts: allPersonal
          ? people.map((_p, i) =>
              sumMoney(amounts.map((a) => (a.parts as number[])[i])),
            )
          : null,
      },
    };
  };

  const taxableIncome = [
    personal(
      "salary",
      (p) => sumMoney([p.salary, -p.salaryChanges]),
      sumMoney([row.salary, -row.salaryChanges]),
    ),
    personal(
      "otherIncome",
      (p) => sumMoney([p.otherIncome, -p.otherIncomeChanges]),
      sumMoney([row.otherIncome, -row.otherIncomeChanges]),
    ),
    personal("salaryChanges", (p) => p.salaryChanges, row.salaryChanges),
    personal(
      "otherIncomeChanges",
      (p) => p.otherIncomeChanges,
      row.otherIncomeChanges,
    ),
    personal(
      "investmentIncomeTaxable",
      (p) => p.investmentIncomeTaxable,
      row.investmentIncomeTaxable,
    ),
  ];
  const taxes = [
    personal("incomeTax", (p) => p.incomeTax, row.incomeTax),
    personal("investmentTax", (p) => p.investmentTax, row.investmentTax),
    personal(
      "medicareLevySurcharge",
      (p) => p.medicareLevySurcharge,
      row.medicareLevySurcharge,
    ),
    personal("division293Tax", (p) => p.division293Tax, row.division293Tax),
  ];
  const expenses = [
    household("expenses", sumMoney([row.expenses, -row.expenseChanges])),
    household("expenseChanges", row.expenseChanges),
    household("mortgageRepayment", row.mortgageRepayment),
  ];
  // Investments outside super from the start of the year to its end: what the
  // surplus added (or spending drew), what they earned, and the taxes paid
  // from them. The closing balance is the server's, which cannot go below zero.
  const investmentTaxes = (p: {
    investmentTax: number;
    medicareLevySurcharge: number;
    division293Tax: number;
  }) => -sumMoney([p.investmentTax, p.medicareLevySurcharge, p.division293Tax]);
  const other = [
    personal("salarySacrifice", (p) => p.salarySacrifice, row.salarySacrifice),
    personal("agePension", (p) => p.agePension, row.agePension),
    ...(row.agePensionAssets > 0
      ? [household("agePensionAssets", row.agePensionAssets)]
      : []),
    personal("nonSuperStart", (p) => p.nonSuperStart, row.nonSuperStart),
    ...(row.oneOffAmount > 0
      ? [household("oneOffAmount", row.oneOffAmount)]
      : []),
    personal(
      "nonSuperInvested",
      (p) => p.nonSuperInvested,
      row.nonSuperInvested,
    ),
    personal(
      "investmentGrowth",
      (p) => p.investmentGrowth,
      row.investmentGrowth,
    ),
    personal("nonSuperTaxesPaid", investmentTaxes, investmentTaxes(row)),
  ];
  const superLines = [
    personal("superStart", (p) => p.superStart, row.superStart),
    personal(
      "concessionalContributions",
      (p) => p.concessionalContributions,
      row.concessionalContributions,
    ),
    personal(
      "contributionsTax",
      (p) => -p.contributionsTax,
      -row.contributionsTax,
    ),
    personal(
      "nonConcessionalContributions",
      (p) => p.nonConcessionalContributions,
      row.nonConcessionalContributions,
    ),
    personal(
      "superMinimumWithdrawal",
      (p) => -p.superMinimumWithdrawal,
      -row.superMinimumWithdrawal,
    ),
    personal(
      "superWithdrawals",
      (p) => -sumMoney([p.superWithdrawals, -p.superMinimumWithdrawal]),
      -sumMoney([row.superWithdrawals, -row.superMinimumWithdrawal]),
    ),
    personal(
      "superGrowthBeforeTax",
      (p) => p.superGrowthBeforeTax,
      row.superGrowthBeforeTax,
    ),
    personal(
      "superEarningsTax",
      (p) => -p.superEarningsTax,
      -row.superEarningsTax,
    ),
    personal("superGrowth", (p) => p.superGrowth, row.superGrowth),
  ];

  const groups: Group[] = [
    {
      key: "taxableIncome",
      title: t("groups.taxableIncome"),
      lines: taxableIncome,
      subtotal: subtotalOf(taxableIncome),
    },
    {
      key: "other",
      title: t("groups.other"),
      lines: other,
      subtotal: personal("nonSuperEnd", (p) => p.nonSuperEnd, row.nonSuperEnd),
    },
    {
      key: "taxes",
      title: t("groups.taxes"),
      lines: taxes,
      subtotal: subtotalOf(taxes),
    },
    {
      key: "expenses",
      title: t("groups.expenses"),
      lines: expenses,
      subtotal: subtotalOf(expenses),
    },
    {
      key: "super",
      title: t("groups.super"),
      lines: superLines,
      // The server's closing balance, which cannot fall below zero.
      subtotal: personal("superEnd", (p) => p.superEnd, row.superEnd),
    },
    {
      key: "test",
      title: t("groups.test"),
      lines: [
        household("bridgeRequired", row.bridgeRequired),
        text("bridgeOk", yesNo(row.bridgeOk)),
        household("superAtPreservation", row.superAtPreservation),
        household("superRequired", row.superRequired),
        text("superOk", yesNo(row.superOk)),
        text("combinedOk", yesNo(row.combinedOk)),
        text("lastsOk", yesNo(row.lastsOk)),
        row.shortfall === 0
          ? text("shortfall", t("none"))
          : household("shortfall", row.shortfall),
      ],
    },
  ];

  const columnCount = 2 + (perPerson ? people.length : 0);
  const cells = (amount: Amount) => {
    if (amount.kind === "text") {
      return (
        <>
          {perPerson && people.map((_p, i) => <Td key={i} align="right" />)}
          <Td align="right">{amount.text}</Td>
        </>
      );
    }
    return (
      <>
        {perPerson &&
          people.map((_p, i) => (
            <Td key={i} align="right">
              {amount.parts ? money(amount.parts[i]) : ""}
            </Td>
          ))}
        <Td align="right">{money(amount.total)}</Td>
      </>
    );
  };

  return (
    <div className="py-1">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        {t("title", {
          year: String(row.year),
          ages: row.ages.join(t("ageSeparator")),
        })}
      </h3>
      <div className="mt-2 overflow-x-clip">
        <table
          className={TABLE_CLASS}
          aria-label={t("ariaLabel", { year: String(row.year) })}
        >
          <thead
            className="sticky z-10 bg-white dark:bg-gray-800"
            style={{ top: stickyTop }}
          >
            <tr>
              <Th>{t("columns.item")}</Th>
              {perPerson &&
                people.map((_p, i) => (
                  <Th key={i} align="right">
                    {names[i] || t("columns.person", { number: i + 1 })}
                  </Th>
                ))}
              <Th align="right">
                {perPerson ? t("columns.total") : t("columns.amount")}
              </Th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.key} className={TABLE_BODY_CLASS}>
              <tr>
                <Th
                  scope="rowgroup"
                  colSpan={columnCount}
                  className="bg-blue-50 text-blue-900 dark:bg-blue-900/40 dark:text-blue-100 font-semibold"
                >
                  {g.title}
                </Th>
              </tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <Td>{l.label}</Td>
                  {cells(l.amount)}
                </tr>
              ))}
              {g.subtotal && (
                <tr className="border-t-2 border-gray-300 font-semibold dark:border-gray-600">
                  <Td>{g.subtotal.label}</Td>
                  {cells(g.subtotal.amount)}
                </tr>
              )}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}
