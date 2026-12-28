import {
  STATEMENT_AMOUNT_FIELDS,
  StatementAmountField,
  StatementAmounts,
} from "./statement-fields";

/**
 * Reads an AMMA (AMIT member annual) statement's rows into statement figures
 * (docs/specs/investment-tax-statements.md section 7). It reads only what is
 * printed beside a return label or an AMIT cost base line, and never guesses:
 * a figure with no amount, a negative one, or two different ones is left unset.
 */
export interface StatementReading {
  amounts: Partial<StatementAmounts>;
  /** Figures the statement shows with amounts that disagree, or negative. */
  unclear: StatementAmountField[];
  /** The year in "year ended 30 June YYYY", or null. */
  financialYear: number | null;
  /** Upper-case words, for matching the holding's code. */
  codes: string[];
  /** The statement's text, for matching the holding's name. */
  text: string;
}

const RETURN_CODES: Partial<Record<StatementAmountField, string>> = {
  nonPrimaryProductionIncome: "13U",
  frankedDistributions: "13C",
  frankingCredits: "13Q",
  tfnAmountsWithheld: "13R",
  netCapitalGain: "18A",
  totalCapitalGains: "18H",
  assessableForeignIncome: "20E",
  otherNetForeignIncome: "20M",
  foreignIncomeTaxOffset: "20O",
};

/** "$1,234.56", "40.00", "$155"; brackets or a minus sign mean negative. */
const MONEY = /^([(-]?)\$?(-?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?)\)?$/;

interface Money {
  value: number;
  /** Printed with a "$" or cents, so it cannot be a note or page number. */
  marked: boolean;
}

function money(token: string): Money | null {
  const match = MONEY.exec(token);
  if (!match) return null;
  const negative = match[1] !== "" || match[2] !== "";
  const value = Number(match[3].replace(/,/g, ""));
  return {
    value: negative ? -value : value,
    marked: token.includes("$") || match[3].includes("."),
  };
}

/**
 * A row's amount: the one "$"/cents figure on it, or a bare whole number that
 * ends the row. "ambiguous" when the row holds several.
 */
function rowAmount(tokens: string[]): number | null | "ambiguous" {
  const marked = tokens.flatMap((token) => {
    const found = money(token);
    return found?.marked ? [found.value] : [];
  });
  if (marked.length > 1) {
    return new Set(marked).size === 1 ? marked[0] : "ambiguous";
  }
  if (marked.length === 1) return marked[0];
  const last = money(tokens[tokens.length - 1] ?? "");
  return last ? last.value : null;
}

/** The AMIT figures a row names; "excess (decrease)" lowers the cost base. */
function amitFields(row: string): StatementAmountField[] {
  if (!/cost\s*base/i.test(row)) return [];
  const decrease = /\b(excess|decrease)\b/i.test(row);
  const increase = /\b(shortfall|increase)\b/i.test(row);
  if (decrease === increase) return [];
  return [decrease ? "amitCostBaseDecrease" : "amitCostBaseIncrease"];
}

export function readStatementRows(rows: readonly string[]): StatementReading {
  const seen = new Map<StatementAmountField, Set<number>>();
  const unclear = new Set<StatementAmountField>();
  const codes = new Set<string>();
  let financialYear: number | null = null;

  for (const row of rows) {
    const year = /\b(?:ended|ending)\s+30(?:th)?\s+June\s+(20\d\d)\b/i.exec(
      row,
    );
    financialYear ??= year ? Number(year[1]) : null;
    const tokens = row.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      const word = token.replace(/[^A-Za-z0-9]/g, "");
      if (/^[A-Z][A-Z0-9]{2,5}$/.test(word)) codes.add(word);
    }
    const labelled = STATEMENT_AMOUNT_FIELDS.filter((field) =>
      tokens.some(
        (t) => t.replace(/[^A-Za-z0-9]/g, "") === RETURN_CODES[field],
      ),
    );
    const fields = labelled.length ? labelled : amitFields(row);
    if (fields.length === 0) continue;
    const amount = fields.length === 1 ? rowAmount(tokens) : "ambiguous";
    if (amount === null) continue;
    for (const field of fields) {
      if (amount === "ambiguous" || amount < 0) unclear.add(field);
      else seen.set(field, (seen.get(field) ?? new Set()).add(amount));
    }
  }

  const amounts: Partial<StatementAmounts> = {};
  for (const field of STATEMENT_AMOUNT_FIELDS) {
    const values = seen.get(field);
    if (values && values.size > 1) unclear.add(field);
    else if (values && !unclear.has(field)) amounts[field] = [...values][0];
  }
  return {
    amounts,
    unclear: STATEMENT_AMOUNT_FIELDS.filter((f) => unclear.has(f)),
    financialYear,
    codes: [...codes],
    text: rows.join("\n"),
  };
}
