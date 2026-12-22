import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import { RateGapEntry } from './RateGapEntry';

const mockSaveManualRate = vi.fn();
vi.mock('@/lib/exchange-rates', () => ({
  exchangeRatesApi: {
    saveManualRate: (...args: unknown[]) => mockSaveManualRate(...args),
  },
}));

const rateInputs = () => screen.getAllByLabelText(/^1 USD in AUD on /);

describe('RateGapEntry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks for a rate on the first day and every 45 days to the end of the run', () => {
    render(
      <RateGapEntry
        range={{ key: 'USD->AUD', start: '2025-01-01', end: '2025-03-01' }}
        onSaved={vi.fn()}
      />,
    );
    expect(rateInputs()).toHaveLength(2);
  });

  it('saves the typed rate for its own date and asks the figures again', async () => {
    mockSaveManualRate.mockResolvedValue({ saved: true, rateDate: '2025-02-15' });
    const onSaved = vi.fn();
    render(
      <RateGapEntry
        range={{ key: 'USD->AUD', start: '2025-01-01', end: '2025-03-01' }}
        onSaved={onSaved}
      />,
    );
    const second = rateInputs()[1];
    fireEvent.change(second, { target: { value: '1.6' } });
    fireEvent.blur(second);
    const buttons = screen.getAllByRole('button', { name: 'Save rate' });
    expect(buttons[0]).toBeDisabled();
    await act(async () => {
      fireEvent.click(buttons[1]);
    });
    expect(mockSaveManualRate).toHaveBeenCalledWith('USD', 'AUD', 1.6, '2025-02-15');
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Rate saved.')).toBeInTheDocument();
  });

  it('offers at most six dates and says how many more follow', () => {
    render(
      <RateGapEntry
        range={{ key: 'USD->AUD', start: '2020-01-01', end: '2021-12-31' }}
        onSaved={vi.fn()}
      />,
    );
    expect(rateInputs()).toHaveLength(6);
    expect(screen.getByText(/more dates will be asked for/)).toBeInTheDocument();
  });

  it('renders nothing for a key that is not a pair', () => {
    const { container } = render(
      <RateGapEntry range={{ key: 'nonsense', start: '2025-01-01', end: '2025-01-02' }} onSaved={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
