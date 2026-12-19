import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import { ManualDatedRateCard } from './ManualDatedRateCard';

const mockSaveManualRate = vi.fn();
vi.mock('@/lib/exchange-rates', () => ({
  exchangeRatesApi: {
    saveManualRate: (...args: unknown[]) => mockSaveManualRate(...args),
  },
}));

vi.mock('@/hooks/useFinancialToday', () => ({
  useFinancialToday: () => '2026-12-18',
}));

// A plain date field, so a test names the day directly in YYYY-MM-DD.
vi.mock('@/components/ui/DateInput', () => ({
  DateInput: ({
    label,
    value,
    error,
    onDateChange,
  }: {
    label: string;
    value: string;
    error?: string;
    onDateChange: (v: string) => void;
  }) => (
    <label>
      {label}
      <input aria-label={label} value={value} onChange={(e) => onDateChange(e.target.value)} />
      {error && <span>{error}</span>}
    </label>
  ),
}));

const typeRate = (value: string) => {
  const input = screen.getByLabelText('1 USD in AUD');
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

describe('ManualDatedRateCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves the typed rate for the chosen past date and reads the history again', async () => {
    mockSaveManualRate.mockResolvedValue({ saved: true, rateDate: '2019-03-15' });
    const onSaved = vi.fn();
    render(<ManualDatedRateCard code="USD" reportingCurrency="AUD" onSaved={onSaved} />);

    expect(screen.getByRole('button', { name: 'Save Rate' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2019-03-15' } });
    typeRate('1.42');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Rate' }));
    });

    expect(mockSaveManualRate).toHaveBeenCalledWith('USD', 'AUD', 1.42, '2019-03-15');
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Saved the rate for 2019-03-15.')).toBeInTheDocument();
  });

  it('defaults to today', async () => {
    mockSaveManualRate.mockResolvedValue({ saved: true, rateDate: '2026-12-18' });
    render(<ManualDatedRateCard code="USD" reportingCurrency="AUD" onSaved={vi.fn()} />);
    typeRate('1.5');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Rate' }));
    });
    expect(mockSaveManualRate).toHaveBeenCalledWith('USD', 'AUD', 1.5, '2026-12-18');
  });

  it('says a stored rate for that date was kept', async () => {
    mockSaveManualRate.mockResolvedValue({ saved: false, rateDate: '2020-01-02' });
    render(<ManualDatedRateCard code="USD" reportingCurrency="AUD" onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2020-01-02' } });
    typeRate('1.5');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Rate' }));
    });
    expect(
      screen.getByText('A rate for 2020-01-02 is already stored, so it was kept.'),
    ).toBeInTheDocument();
  });

  it('refuses a future date without asking the server', () => {
    render(<ManualDatedRateCard code="USD" reportingCurrency="AUD" onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-19' } });
    typeRate('1.5');
    expect(screen.getByText('Pick today or an earlier date.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Rate' })).toBeDisabled();
    expect(mockSaveManualRate).not.toHaveBeenCalled();
  });

  it('shows the server error when the save fails', async () => {
    mockSaveManualRate.mockRejectedValue(new Error('boom'));
    render(<ManualDatedRateCard code="USD" reportingCurrency="AUD" onSaved={vi.fn()} />);
    typeRate('1.5');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Rate' }));
    });
    expect(screen.getByRole('status')).toHaveTextContent(/boom|could not be saved/);
  });
});
