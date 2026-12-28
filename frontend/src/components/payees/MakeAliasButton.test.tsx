import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@/test/render';
import { MakeAliasButton } from './MakeAliasButton';
import { payeesApi } from '@/lib/payees';
import { notifyAiAction } from '@/lib/aiActionSignal';
import { useAuthStore } from '@/store/authStore';
import type { Payee } from '@/types/payee';

vi.mock('@/lib/payees', () => ({ payeesApi: { makeAlias: vi.fn() } }));
vi.mock('@/lib/aiActionSignal', () => ({ notifyAiAction: vi.fn() }));

const shop = { id: 'p-shop', name: 'Woolworths' } as Payee;
const imported = { id: 'p-raw', name: 'WOOLIES 123' } as Payee;

describe('MakeAliasButton', () => {
  const onApplied = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ actingAsUserId: null });
    vi.mocked(payeesApi.makeAlias).mockResolvedValue({ payee: shop, mergedPayeeId: null });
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

  it('aliases the name to the payee found by search', async () => {
    await open([shop]);
    await type('Woolworths');
    await confirm('Make alias');
    expect(payeesApi.makeAlias).toHaveBeenCalledWith({
      alias: 'WOOLIES 123',
      targetPayeeId: 'p-shop',
    });
    expect(onApplied).toHaveBeenCalledWith(shop, undefined);
    expect(notifyAiAction).toHaveBeenCalled();
  });

  it('asks for a new payee when nobody has the name typed, and says so', async () => {
    await open([shop]);
    await type('Coles');
    expect(screen.getByText('A new payee "Coles" will be created.')).toBeInTheDocument();
    await confirm('Make alias');
    expect(payeesApi.makeAlias).toHaveBeenCalledWith({
      alias: 'WOOLIES 123',
      newPayeeName: 'Coles',
    });
  });

  it('warns of a merge and reports the payee removed', async () => {
    vi.mocked(payeesApi.makeAlias).mockResolvedValue({ payee: shop, mergedPayeeId: 'p-raw' });
    await open([shop, imported]);
    expect(screen.getByText(/is a payee of its own/)).toBeInTheDocument();
    await type('Woolworths');
    await confirm('Merge and make alias');
    expect(onApplied).toHaveBeenCalledWith(shop, 'p-raw');
  });

  it('is not offered to a delegate', () => {
    useAuthStore.setState({ actingAsUserId: 'owner' });
    render(<MakeAliasButton name="WOOLIES 123" payees={[shop]} onApplied={onApplied} />);
    expect(screen.queryByRole('button', { name: 'Make alias' })).not.toBeInTheDocument();
  });
});
