import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@/test/render';
import { DeleteUnusedPayeesDialog } from './DeleteUnusedPayeesDialog';
import { payeesApi } from '@/lib/payees';
import type { Payee } from '@/types/payee';

vi.mock('@/lib/payees', () => ({ payeesApi: { deleteUnusedPayees: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const payee = (id: string, over: Partial<Payee>) =>
  ({ id, name: id, usageCount: 0, aliasCount: 0, ...over }) as Payee;

describe('DeleteUnusedPayeesDialog', () => {
  beforeEach(() => vi.mocked(payeesApi.deleteUnusedPayees).mockResolvedValue({ deleted: 1 }));

  it('offers only payees with no use and no alias, and deletes the ticked ones', async () => {
    const payees = [
      payee('unused', {}),
      payee('kept', {}),
      payee('used', { usageCount: 2 }),
      payee('aliased', { aliasCount: 1 }),
      payee('unknown', { usageCount: undefined }),
    ];
    const onSuccess = vi.fn();
    render(<DeleteUnusedPayeesDialog payees={payees} onClose={vi.fn()} onSuccess={onSuccess} />);

    expect(screen.queryByText('used')).toBeNull();
    expect(screen.queryByText('aliased')).toBeNull();
    expect(screen.queryByText('unknown')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'kept' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete 1 payee' }));
    });

    expect(payeesApi.deleteUnusedPayees).toHaveBeenCalledWith(['unused']);
    expect(onSuccess).toHaveBeenCalled();
  });
});
