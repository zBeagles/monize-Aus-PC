import { describe, it, expect } from 'vitest';
import {
  FROLLO_COLUMN_MAPPING,
  FROLLO_HEADERS,
  buildFrolloImportFiles,
  isFrolloCsv,
  readFrolloExports,
} from './frollo';

const header = FROLLO_HEADERS.join(',');
const row = (id: string, number: string, name: string, description = 'Shop') =>
  `${id},${description},,-5,AUD,12/12/2026,12/12/2026,${number},${name},debit,direct_debit,Bank,Unknown,living,Groceries,,,TRUE`;

describe('frollo', () => {
  it('recognises the export headings, with or without a byte order mark', () => {
    expect(isFrolloCsv([...FROLLO_HEADERS])).toBe(true);
    expect(isFrolloCsv(['\uFEFFtransaction_id', ...FROLLO_HEADERS.slice(1)])).toBe(true);
    expect(isFrolloCsv(['Date', 'Amount'])).toBe(false);
  });

  it('maps the columns the import reads', () => {
    expect(FROLLO_COLUMN_MAPPING).toMatchObject({ date: 5, amount: 3, payee: 1, category: 14, bankIdColumn: 0 });
  });

  it('groups rows by account, dropping blank rows and repeated ids', () => {
    const blank = ','.repeat(FROLLO_HEADERS.length - 1);
    const first = [header, row('1', 'x1', 'Everyday', '"Two\nlines, quoted"'), row('2', 'x2', 'Saver'), blank].join('\r\n');
    const second = [header, row('1', 'x1', 'Everyday'), row('3', 'x1', 'Everyday')].join('\n');

    const { accounts, headerLine } = readFrolloExports([first, second]);

    expect(headerLine).toBe(header);
    expect(accounts.map((a) => [a.name, a.rows.length])).toEqual([['Everyday', 2], ['Saver', 1]]);
    expect(accounts[0].rows[0]).toContain('"Two\nlines, quoted"');
  });

  it('puts Frollo accounts that share a target in one file', () => {
    const { accounts, headerLine } = readFrolloExports([
      [header, row('1', 'x1', 'Everyday'), row('2', 'x2', 'Saver')].join('\n'),
    ]);

    const files = buildFrolloImportFiles(accounts, headerLine, { [accounts[0].key]: 'a', [accounts[1].key]: 'a' });

    expect(files).toHaveLength(1);
    expect(files[0].fileContent.split('\n')).toHaveLength(3);
  });

  it('reads both date styles as year-month-day', () => {
    const iso = row('2', 'x1', 'Everyday').replace(/12\/12\/2026/g, '2026-12-11');
    const { accounts } = readFrolloExports([[header, row('1', 'x1', 'Everyday'), iso].join('\n')]);

    const dates = accounts[0].rows.map((r) => r.split(',')[FROLLO_COLUMN_MAPPING.date]);
    expect(dates).toEqual(['2026-12-12', '2026-12-11']);
  });

  it('builds one file for each account that has a chosen account', () => {
    const { accounts, headerLine } = readFrolloExports([
      [header, row('1', 'x1', 'Everyday'), row('2', 'x2', 'Saver')].join('\n'),
    ]);

    const files = buildFrolloImportFiles(accounts, headerLine, { [accounts[0].key]: 'acc-1', [accounts[1].key]: '' });

    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ fileName: 'Everyday', selectedAccountId: 'acc-1' });
    expect(files[0].fileContent.split('\n')).toHaveLength(2);
  });
});
