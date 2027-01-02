import type { CsvColumnMappingConfig, ParsedQifResponse } from '@/lib/import';
import type { ImportFileData } from './import-utils';

/**
 * The Frollo app's CSV export: one file holding the rows of every account
 * linked in Frollo. It is split here into one file per account, and each goes
 * through the ordinary CSV import with the fixed column mapping below.
 */
export const FROLLO_HEADERS = [
  'transaction_id', 'description', 'user_description', 'amount', 'currency',
  'transaction_date', 'posted_date', 'account_number', 'account_name',
  'credit_debit', 'transaction_type', 'provider_name', 'merchant_name',
  'budget_category', 'category_name', 'user_tags', 'notes', 'included',
] as const;

const column = (name: (typeof FROLLO_HEADERS)[number]) => FROLLO_HEADERS.indexOf(name);

export const FROLLO_COLUMN_MAPPING: CsvColumnMappingConfig = {
  date: column('transaction_date'),
  amount: column('amount'),
  payee: column('description'),
  category: column('category_name'),
  memo: column('notes'),
  tags: column('user_tags'),
  bankIdColumn: column('transaction_id'),
  // `readFrolloExports` rewrites every date to this.
  dateFormat: 'YYYY-MM-DD',
  hasHeader: true,
  delimiter: ',',
};

export interface FrolloAccount {
  /** Provider, account number and currency: what tells one account from another. */
  key: string;
  name: string;
  number: string;
  provider: string;
  currency: string;
  rows: string[];
}

export interface FrolloExport {
  headerLine: string;
  accounts: FrolloAccount[];
}

const normalise = (header: string) => header.replace(/^\uFEFF/, '').trim().toLowerCase();

export function isFrolloCsv(headers: readonly string[]): boolean {
  return headers.length === FROLLO_HEADERS.length
    && headers.every((header, i) => normalise(header) === FROLLO_HEADERS[i]);
}

/** The records of a comma-separated file: each one's own text and its fields. */
export function splitCsvRecords(content: string): { raw: string; fields: string[] }[] {
  const records: { raw: string; fields: string[] }[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let start = 0;

  const endRecord = (end: number) => {
    fields.push(field.trim());
    if (fields.some((f) => f !== '')) records.push({ raw: content.slice(start, end), fields });
    fields = [];
    field = '';
  };

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (content[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',') {
      fields.push(field.trim());
      field = '';
    } else if (char === '\n' || char === '\r') {
      endRecord(i);
      if (char === '\r' && content[i + 1] === '\n') i++;
      start = i + 1;
    } else field += char;
  }
  endRecord(content.length);
  return records;
}

/**
 * Frollo writes `YYYY-MM-DD`, and a file saved again from a spreadsheet comes
 * out `DD/MM/YYYY`. Both are given to the import as the former; anything else
 * is left as it is, for the preview to report.
 */
function isoDate(value: string): string {
  const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!dayFirst) return value;
  const [, day, month, year] = dayFirst;
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

const DATE_COLUMNS = [column('transaction_date'), column('posted_date')];

const csvRecord = (fields: readonly string[]) =>
  fields.map((field) => (/[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field)).join(',');

/**
 * Group the rows of one or more Frollo exports by account. A transaction id
 * seen before (two exports that overlap) is taken once.
 */
export function readFrolloExports(contents: readonly string[]): FrolloExport {
  const accounts = new Map<string, FrolloAccount>();
  const seenIds = new Set<string>();
  let headerLine: string = FROLLO_HEADERS.join(',');

  for (const content of contents) {
    const [header, ...records] = splitCsvRecords(content);
    if (!header || !isFrolloCsv(header.fields)) continue;
    headerLine = header.raw.replace(/^\uFEFF/, '');
    for (const { fields } of records) {
      const value = (name: (typeof FROLLO_HEADERS)[number]) => fields[column(name)] ?? '';
      const id = value('transaction_id');
      if (id) {
        if (seenIds.has(id)) continue;
        seenIds.add(id);
      }
      const name = value('account_name');
      const number = value('account_number');
      const provider = value('provider_name');
      const currency = value('currency').toUpperCase();
      const key = JSON.stringify([provider, number, name, currency]);
      const account = accounts.get(key) ?? { key, name, number, provider, currency, rows: [] };
      account.rows.push(csvRecord(fields.map((f, i) => (DATE_COLUMNS.includes(i) ? isoDate(f) : f))));
      accounts.set(key, account);
    }
  }
  return { headerLine, accounts: [...accounts.values()] };
}

/**
 * One import file per chosen account. Frollo accounts sent to the same account
 * share a file: as separate files, the later one's duplicate check would pair
 * its rows with the earlier one's and leave them out.
 */
export function buildFrolloImportFiles(
  frolloAccounts: readonly FrolloAccount[],
  headerLine: string,
  choices: Readonly<Record<string, string>>,
): ImportFileData[] {
  const targets = [...new Set(frolloAccounts.map((a) => choices[a.key]).filter(Boolean))];
  return targets.map((accountId) => {
    const sources = frolloAccounts.filter((a) => choices[a.key] === accountId);
    return {
      fileName: sources.map((a) => a.name || a.number).join(', '),
      fileContent: [headerLine, ...sources.flatMap((a) => a.rows)].join('\n'),
      fileType: 'csv' as const,
      parsedData: null as unknown as ParsedQifResponse,
      selectedAccountId: accountId,
      matchConfidence: 'exact' as const,
    };
  });
}
