import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import { ManualRateEntry, parseRatePair } from './ManualRateEntry';

const mockSaveManualRate = vi.fn();
vi.mock('@/lib/exchange-rates', () => ({
  exchangeRatesApi: {
    saveManualRate: (...args: unknown[]) => mockSaveManualRate(...args),
  },
}));

describe('parseRatePair', () => {
  it('reads the server pair format', () => {
    expect(parseRatePair('USD->AUD')).toEqual({ from: 'USD', to: 'AUD' });
  });

  it('refuses anything else', () => {
    expect(parseRatePair('USD/AUD')).toBeNull();
    expect(parseRatePair('')).toBeNull();
  });
});

describe('ManualRateEntry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when no pair can be read', () => {
    const { container } = render(<ManualRateEntry pairs={['nonsense']} onSaved={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('saves the typed rate for the pair and asks the figures again', async () => {
    mockSaveManualRate.mockResolvedValue({ saved: true, rateDate: '2026-12-17' });
    const onSaved = vi.fn();
    render(<ManualRateEntry pairs={['USD->AUD']} onSaved={onSaved} />);

    const save = screen.getByRole('button', { name: 'Save rate' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('1 USD in AUD'), { target: { value: '1.52' } });
    fireEvent.blur(screen.getByLabelText('1 USD in AUD'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    });

    expect(mockSaveManualRate).toHaveBeenCalledWith('USD', 'AUD', 1.52);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Rate saved for today.')).toBeInTheDocument();
  });

  it('says a stored rate was kept', async () => {
    mockSaveManualRate.mockResolvedValue({ saved: false, rateDate: '2026-12-17' });
    render(<ManualRateEntry pairs={['USD->AUD']} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('1 USD in AUD'), { target: { value: '1.5' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    });
    expect(screen.getByText('A rate for today is already stored, so it was kept.')).toBeInTheDocument();
  });

  it('shows a failed save as a failure', async () => {
    mockSaveManualRate.mockRejectedValue(new Error('boom'));
    const onSaved = vi.fn();
    render(<ManualRateEntry pairs={['USD->AUD']} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('1 USD in AUD'), { target: { value: '1.5' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    });
    expect(onSaved).not.toHaveBeenCalled();
    expect(mockSaveManualRate).toHaveBeenCalled();
  });
});
