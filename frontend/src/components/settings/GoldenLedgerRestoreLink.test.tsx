import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, waitFor } from '@/test/render';
import {
  GoldenLedgerRestoreLink,
  GOLDEN_LEDGER_BACKUP_FILE_NAME,
  GOLDEN_LEDGER_BACKUP_URL,
} from './GoldenLedgerRestoreLink';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('react-hot-toast', () => ({ default: { error: toastError, success: vi.fn() } }));

describe('GoldenLedgerRestoreLink', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    toastError.mockClear();
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says on the tooltip that the file is for regression testing only', () => {
    render(<GoldenLedgerRestoreLink onSelected={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Restore the golden ledger' })).toBeInTheDocument();
    expect(screen.getByLabelText(/for regression testing only/i)).toBeInTheDocument();
  });

  it('hands the bundled file to the restore form as a file', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['x'], { type: 'application/gzip' }),
    });
    const onSelected = vi.fn();
    render(<GoldenLedgerRestoreLink onSelected={onSelected} />);
    fireEvent.click(screen.getByRole('button', { name: 'Restore the golden ledger' }));
    await waitFor(() => expect(onSelected).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(GOLDEN_LEDGER_BACKUP_URL, expect.anything());
    const file = onSelected.mock.calls[0][0] as File;
    expect(file.name).toBe(GOLDEN_LEDGER_BACKUP_FILE_NAME);
    expect(file).toBeInstanceOf(File);
  });

  it('tells the person when the file is missing from the installation', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    const onSelected = vi.fn();
    render(<GoldenLedgerRestoreLink onSelected={onSelected} />);
    fireEvent.click(screen.getByRole('button', { name: 'Restore the golden ledger' }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(onSelected).not.toHaveBeenCalled();
  });
});

describe('the bundled golden ledger backup', () => {
  const file = path.join(process.cwd(), 'public', GOLDEN_LEDGER_BACKUP_URL);

  it('is a plain gzip backup the restore reads, not an encrypted one', () => {
    const bytes = readFileSync(file);
    expect(bytes.subarray(0, 2).toString('hex')).toBe('1f8b');
    const doc = JSON.parse(gunzipSync(bytes).toString('utf8'));
    expect(doc.version).toBe(1);
    expect(doc.accounts.length).toBeGreaterThan(0);
    expect(doc.transactions.length).toBeGreaterThan(0);
  });
});
