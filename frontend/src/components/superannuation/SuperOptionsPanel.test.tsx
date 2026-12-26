import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test/render';
import type { Account } from '@/types/account';
import type { SuperannuationFund } from '@/types/superannuation';
import { SuperOptionsPanel } from './SuperOptionsPanel';

const api = {
  getOptions: vi.fn(),
  addOption: vi.fn(),
  removeOption: vi.fn(),
  recordBalance: vi.fn(),
  recordOptionBalance: vi.fn(),
  setSplit: vi.fn(),
  createSwitch: vi.fn(),
  deleteSwitch: vi.fn(),
  deleteSplit: vi.fn(),
};
vi.mock('@/lib/superannuation', () => ({
  superannuationApi: new Proxy(
    {},
    {
      get:
        (_, key) =>
        (...args: unknown[]) =>
          api[key as keyof typeof api](...args),
    },
  ),
}));
vi.mock('@/lib/investments', () => ({
  investmentsApi: {
    getSecurities: () => Promise.resolve([{ id: 's-3', name: 'Cash option', securityType: 'SUPER_FUND' }]),
  },
}));

const account = { id: 'acc', name: 'Example Super', currencyCode: 'AUD' } as Account;
const fund = { trackingMethod: 'balance' } as SuperannuationFund;
const option = (id: string, name: string, balance: number, cost: number) => ({
  id,
  securityId: `s-${id}`,
  symbol: name,
  name,
  kind: 'shared' as const,
  balance,
  cost,
});

describe('SuperOptionsPanel', () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset().mockResolvedValue({ earnings: 0 }));
    api.getOptions.mockResolvedValue({
      options: [option('1', 'Balanced', 51000, 50000), option('2', 'Aggressive', 53000, 51500)],
      splits: [{ effectiveDate: '2025-10-01', optionId: '2', percent: 100 }],
      switches: [{ id: 'sw', date: '2025-10-01', fromOptionId: '1', toOptionId: '2', amount: 50500 }],
      beforeSwitching: 500,
      inconsistent: null,
    });
  });

  const open = async () => {
    const onChanged = vi.fn();
    await act(async () => {
      render(<SuperOptionsPanel account={account} fund={fund} onChanged={onChanged} />);
    });
    return onChanged;
  };

  it('shows each option with its own statement form, and no fund-level one', async () => {
    await open();
    expect(screen.getByLabelText('Statement balance of Balanced')).toBeInTheDocument();
    expect(screen.getByLabelText('Statement balance of Aggressive')).toBeInTheDocument();
    expect(screen.queryByLabelText('Statement balance of Example Super')).not.toBeInTheDocument();
    expect(screen.getByText(/Earned before switching/)).toBeInTheDocument();
  });

  it('adds, removes and deletes a switch', async () => {
    const onChanged = await open();
    fireEvent.change(screen.getByLabelText('Security'), { target: { value: 's-3' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add option' }));
    });
    expect(api.addOption).toHaveBeenCalledWith('acc', 's-3');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove Balanced' }));
    });
    expect(api.removeOption).toHaveBeenCalledWith('acc', '1');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    });
    expect(api.deleteSwitch).toHaveBeenCalledWith('acc', 'sw');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Delete the split from/ }));
    });
    expect(api.deleteSplit).toHaveBeenCalledWith('acc', '2025-10-01');
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(4));
  });

  it('keeps the save buttons off until a split totals 100 and a switch is complete', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Save split' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Record switch' })).toBeDisabled();
  });

  it('says when the entries no longer match the switches', async () => {
    api.getOptions.mockResolvedValue({
      options: [{ ...option('1', 'Balanced', 0, 0), balance: null, cost: null }],
      splits: [],
      switches: [],
      beforeSwitching: null,
      inconsistent: { date: '2025-10-01', switchId: null },
    });
    await open();
    expect(screen.getByText(/no longer match the switches/)).toBeInTheDocument();
  });
});
