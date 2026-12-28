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

/**
 * "$1,234.56" or "40.00"; brackets or a minus sign mean negative, and trailing
 * footnote marks are ignored. A figure needs "$" or cents, so a year, a note
 * number or a page number is never read as money.
 */
const MONEY =
  /^([(-]?)\$?([(-]?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(\)?-?)$/;

/** Looks like an amount, whether or not it can be read as one. */
const AMOUNT_LIKE = /\$\(?-?\d|\d\.\d\d/;

function money(token: string): number | null {
  const bare = token.replace(/[*^#\u2020\u2021]+$/, "");
  const match = MONEY.exec(bare);
  if (!match || !(bare.includes("$") || match[3].includes("."))) return null;
  const negative = `${match[1]}${match[2]}${match[4]}`.match(/[(-]/);
  const value = Number(match[3].replace(/,/g, ""));
  return negative ? -value : value;
}

/**
 * A row's amount. "ambiguous" when the row holds different ones, or something
 * amount-like that cannot be read (taking the next column would be a guess).
 */
function rowAmount(tokens: string[]): number | null | "ambiguous" {
  const values = new Set<number>();
  for (const token of tokens) {
    const value = money(token);
    if (value !== null) values.add(value);
    else if (AMOUNT_LIKE.test(token)) return "ambiguous";
  }
  if (values.size > 1) return "ambiguous";
  return values.size === 1 ? [...values][0] : null;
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
