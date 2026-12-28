import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@/test/render';
import { MakeAliasButton } from './MakeAliasButton';
import { payeesApi } from '@/lib/payees';
import { notifyAiAction } from '@/lib/aiActionSignal';
import type { Payee } from '@/types/payee';

vi.mock('@/lib/payees', () => ({
  payeesApi: {
    getAllAliases: vi.fn(),
    findInactiveByName: vi.fn(),
    create: vi.fn(),
    createAlias: vi.fn(),
    mergePayees: vi.fn(),
  },
}));
vi.mock('@/lib/aiActionSignal', () => ({ notifyAiAction: vi.fn() }));

const shop = { id: 'p-shop', name: 'Woolworths' } as Payee;
const imported = { id: 'p-raw', name: 'WOOLIES 123' } as Payee;

describe('MakeAliasButton', () => {
  const onApplied = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(payeesApi.getAllAliases).mockResolvedValue([]);
    vi.mocked(payeesApi.findInactiveByName).mockResolvedValue(null);
    vi.mocked(payeesApi.mergePayees).mockResolvedValue({ aliasAdded: true } as never);
  });

  const open = async (payees: Payee[]) => {
    render(<MakeAliasButton name="WOOLIES 123" payees={payees} onApplied={onApplied} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Make alias' }));
    });
  };
  const type = async (value: string) => {
    const box = screen.getByRole('textbox', { name: 'Alias of' });
    // The combobox ignores input for 100ms after it opens on focus.
    await act(() => new Promise((r) => setTimeout(r, 150)));
    await act(async () => {
      fireEvent.change(box, { target: { value } });
    });
    await act(async () => {
      // A typed value is committed by the press outside the box.
      fireEvent.mouseDown(document.body);
    });
  };
  const confirm = async (name: string) => {
    const buttons = screen.getAllByRole('button', { name });
    await act(async () => {
      fireEvent.click(buttons[buttons.length - 1]);
    });
  };

  it('is disabled without a name', () => {
    render(<MakeAliasButton name="  " payees={[shop]} onApplied={onApplied} />);
    expect(screen.getByRole('button', { name: 'Make alias' })).toBeDisabled();
  });

  it('adds the name as an alias of the payee found by search', async () => {
    await open([shop]);
    await type('Woolworths');
    await confirm('Make alias');
    expect(payeesApi.createAlias).toHaveBeenCalledWith({ payeeId: 'p-shop', alias: 'WOOLIES 123' });
    expect(payeesApi.create).not.toHaveBeenCalled();
    expect(onApplied).toHaveBeenCalledWith(shop, undefined);
    expect(notifyAiAction).toHaveBeenCalled();
  });

  it('creates the payee typed when nobody has that name', async () => {
    const fresh = { id: 'p-new', name: 'Coles' } as Payee;
    vi.mocked(payeesApi.create).mockResolvedValue(fresh);
    await open([shop]);
    await type('Coles');
    await confirm('Make alias');
    expect(payeesApi.create).toHaveBeenCalledWith({ name: 'Coles' });
    expect(payeesApi.createAlias).toHaveBeenCalledWith({ payeeId: 'p-new', alias: 'WOOLIES 123' });
  });

  it('merges a name that is a payee of its own', async () => {
    await open([shop, imported]);
    expect(screen.getByText(/is a payee of its own/)).toBeInTheDocument();
    await type('Woolworths');
    await confirm('Merge and make alias');
    expect(payeesApi.mergePayees).toHaveBeenCalledWith({
      targetPayeeId: 'p-shop',
      sourcePayeeId: 'p-raw',
      addAsAlias: true,
    });
    expect(payeesApi.createAlias).not.toHaveBeenCalled();
    expect(onApplied).toHaveBeenCalledWith(shop, 'p-raw');
  });

  it('creates no payee when the name is already an alias', async () => {
    vi.mocked(payeesApi.getAllAliases).mockResolvedValue([{ alias: 'woolies 123' }] as never);
    await open([shop]);
    await type('Coles');
    await confirm('Make alias');
    expect(payeesApi.create).not.toHaveBeenCalled();
    expect(payeesApi.createAlias).not.toHaveBeenCalled();
    expect(onApplied).not.toHaveBeenCalled();
  });
});
