import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor, fireEvent } from '@/test/render';
import { RecurringChargesPanel } from './RecurringChargesPanel';

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({ ...numberFormatMockDefaults(), formatCurrency: (a: number) => `$${a.toFixed(2)}` }),
  };
});vi.mock('@/hooks/useDateFormat', () => ({
  useDateFormat: () => ({ dateFormat: 'browser', datePattern: 'YYYY-MM-DD', formatDate: (d: string) => d }),
}));

// The lazily-loaded scheduled-bill form is replaced with a stub that echoes the
// template it was given and can fire onSuccess.
const mockFormProps = vi.fn();
vi.mock('@/components/scheduled-transactions/ScheduledTransactionForm', () => ({
  ScheduledTransactionForm: (props: {
    templateTransaction?: unknown;
    initialFrequency?: string;
    initialNextDueDate?: string;
    onSuccess?: () => void;
  }) => {
    mockFormProps(props.templateTransaction, props.initialFrequency, props.initialNextDueDate);
    return (
      <div data-testid="scheduled-form">
        <button type="button" onClick={() => props.onSuccess?.()}>
          save-bill
        </button>
      </div>
    );
  },
}));

const mockGetRecurringCharges = vi.fn();
vi.mock('@/lib/transactions', () => ({
  transactionsApi: { getRecurringCharges: (...a: unknown[]) => mockGetRecurringCharges(...a) },
}));

// The server's suggestions are the one source of "not yet scheduled".
const mockGetBills = vi.fn();
vi.mock('@/lib/suggestions', () => ({
  suggestionsApi: { getBills: (...a: unknown[]) => mockGetBills(...a) },
}));

const mockGetScheduled = vi.fn();
vi.mock('@/lib/scheduled-transactions', () => ({
  scheduledTransactionsApi: {
    getAll: (...a: unknown[]) => mockGetScheduled(...a),
  },
}));

function charge(overrides: Record<string, unknown> = {}) {
  return {
    key: 'bill|acc-1|p:pay-netflix|CAD|-1',
    accountId: 'acc-1',
    accountName: 'Everyday',
    payeeName: 'Netflix',
    payeeId: 'pay-netflix',
    amount: -15,
    currencyCode: 'CAD',
    frequency: 'MONTHLY',
    nextDueDate: '2026-07-01',
    categoryName: 'Streaming',
    categoryId: 'cat-streaming',
    ...overrides,
  };
}

const suggestions = (...items: unknown[]) => ({ suggestions: items, dismissed: [] });

function schedule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'st-1',
    accountId: 'acc-1',
    name: 'Rent',
    payeeName: 'Landlord',
    payeeId: 'pay-landlord',
    amount: -1200,
    currencyCode: 'CAD',
    frequency: 'MONTHLY',
    nextDueDate: '2026-07-01',
    isActive: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetBills.mockResolvedValue(suggestions(charge()));
  mockGetScheduled.mockResolvedValue([schedule()]);
});

async function renderPanel() {
  await act(async () => {
    render(<RecurringChargesPanel accountId="acc-1" />);
  });
}

describe('RecurringChargesPanel', () => {
  it('lists scheduled bills for the account', async () => {
    await renderPanel();
    await waitFor(() => expect(screen.getByText('Landlord')).toBeInTheDocument());
    expect(screen.getByText('Scheduled')).toBeInTheDocument();
    // Expense: signed and coloured red.
    const amount = screen.getByText('-$1200.00');
    expect(amount).toBeInTheDocument();
    expect(amount.className).toContain('text-red-600');
    expect(screen.getByText(/Next due 2026-07-01/)).toBeInTheDocument();
  });

  it('describes a Custom schedule by its rule', async () => {
    mockGetScheduled.mockResolvedValue([
      schedule({
        frequency: 'CUSTOM',
        customRecurrence: { unit: 'MONTH', interval: 1, monthDays: [1, 15] },
      }),
    ]);
    await renderPanel();
    await waitFor(() => expect(screen.getByText(/Every month on the 1st and 15th/)).toBeInTheDocument());
  });

  it('colours scheduled bills by kind (income green, transfer blue)', async () => {
    mockGetScheduled.mockResolvedValue([
      schedule({ id: 'inc', payeeName: 'Payroll', payeeId: 'pay-job', amount: 2500 }),
      schedule({
        id: 'xfer',
        payeeName: 'To Savings',
        payeeId: null,
        amount: -300,
        isTransfer: true,
        transferAccountId: 'sav-1',
      }),
    ]);
    await renderPanel();
    await waitFor(() => expect(screen.getByText('Payroll')).toBeInTheDocument());

    const income = screen.getByText('+$2500.00');
    expect(income.className).toContain('text-green-600');

    // Transfers carry no +/- sign and are coloured blue.
    const transfer = screen.getByText('$300.00');
    expect(transfer.className).toContain('text-blue-600');
  });

  // Issue #1247: the amount shown is what the next occurrence would post today,
  // in the settlement currency, not the persisted snapshot.
  it("shows the server's effective amount for an FX-sensitive schedule", async () => {
    mockGetScheduled.mockResolvedValue([
      schedule({
        id: 'st-inv',
        payeeName: 'Monthly ETF buy',
        payeeId: null,
        // The security-currency cash impact, pinned at 1.50 when it was EUR.
        amount: -1000,
        currencyCode: 'CAD',
        isInvestment: true,
        // The security is USD now, and USD -> CAD resolves at 1.35.
        effectiveAmount: -1350,
        effectiveAmountComplete: true,
        effectiveCurrencyCode: 'CAD',
      }),
    ]);
    await renderPanel();
    await waitFor(() =>
      expect(screen.getByText('Monthly ETF buy')).toBeInTheDocument(),
    );

    expect(screen.getByText('-$1350.00')).toBeInTheDocument();
    expect(screen.queryByText('-$1000.00')).not.toBeInTheDocument();
    expect(screen.queryByText('-$1500.00')).not.toBeInTheDocument();
  });

  it('signs and colours the row by the occurrence, not the stored amount', async () => {
    // A mixed-sign split parent stored at -10 (an ordinary -100 line beside a
    // SELL line worth +90) whose investment line re-priced to +120: the occurrence
    // is an inflow of 20. Keyed off the stored sign, the row rendered '-$20.00'
    // in red -- the sign, the colour and the number describing two events.
    mockGetScheduled.mockResolvedValue([
      schedule({
        id: 'st-split',
        payeeName: 'Share sale, net of fee',
        payeeId: null,
        amount: -10,
        isSplit: true,
        splits: [
          { id: 'sp-1', kind: 'category', amount: -100 },
          { id: 'sp-2', kind: 'investment', amount: 90, investmentAction: 'SELL' },
        ],
        effectiveAmount: 20,
        effectiveAmountComplete: true,
        effectiveCurrencyCode: 'CAD',
      }),
    ]);
    await renderPanel();
    await waitFor(() =>
      expect(screen.getByText('Share sale, net of fee')).toBeInTheDocument(),
    );

    const amount = screen.getByText('+$20.00');
    expect(amount).toBeInTheDocument();
    expect(amount.className).toContain('text-green-600');
    expect(screen.queryByText('-$20.00')).not.toBeInTheDocument();
  });

  it('keeps an unpriceable bill a bill rather than a grey reminder', async () => {
    // `Number(null)` is 0, which `occurrenceKind` must not reach: the fallback is
    // the schedule's own sign, so the row stays red and marked unavailable.
    mockGetScheduled.mockResolvedValue([
      schedule({
        id: 'st-inv',
        payeeName: 'Monthly ETF buy',
        payeeId: null,
        amount: -1000,
        isInvestment: true,
        effectiveAmount: null,
        effectiveAmountComplete: false,
        // A top-level investment is one scalar times one positive rate, so the
        // server can still prove which way it goes.
        effectiveDirectionAmount: -1000,
        effectiveCurrencyCode: 'CAD',
      }),
    ]);
    await renderPanel();
    await waitFor(() =>
      expect(screen.getByText('Monthly ETF buy')).toBeInTheDocument(),
    );

    expect(screen.getByTestId('unknown-amount')).toBeInTheDocument();
    const row = screen.getByText('Monthly ETF buy').closest('li')!;
    expect(row.innerHTML).toContain('text-red-600');
  });

  it('shows no sign or colour for a direction the server could not derive', async () => {
    // A mixed-sign split whose investment line cannot be priced posts on either
    // side of zero: '+' green or '-' red would both be a guess with a symbol in
    // front of it (issue #1247 re-audit).
    mockGetScheduled.mockResolvedValue([
      schedule({
        id: 'st-split',
        payeeName: 'Sell shares, pay the fee',
        payeeId: null,
        amount: 10,
        isSplit: true,
        effectiveAmount: null,
        effectiveAmountComplete: false,
        effectiveDirectionAmount: null,
        effectiveCurrencyCode: 'CAD',
      }),
    ]);
    await renderPanel();
    await waitFor(() =>
      expect(screen.getByText('Sell shares, pay the fee')).toBeInTheDocument(),
    );

    expect(screen.getByTestId('unknown-amount')).toBeInTheDocument();
    const row = screen.getByText('Sell shares, pay the fee').closest('li')!;
    expect(row.innerHTML).not.toContain('text-red-600');
    expect(row.innerHTML).not.toContain('text-green-600');
  });

  it('prints the date the occurrence actually falls on, not the recurrence slot', async () => {
    // An override addressed to the slot moved this occurrence, and the panel is
    // already sorted by the moved date -- printing `nextDueDate` beside the
    // re-priced amount announced a payment on a day the user had changed
    // (issue #1247).
    mockGetScheduled.mockResolvedValue([
      schedule({
        nextDueDate: '2026-07-01',
        nextOverride: {
          id: 'ovr-1',
          originalDate: '2026-07-01',
          overrideDate: '2026-07-10',
          amount: -1250,
          effectiveAmount: -1250,
        },
      }),
    ]);
    await renderPanel();
    await waitFor(() => expect(screen.getByText('Landlord')).toBeInTheDocument());

    expect(screen.getByText(/Next due 2026-07-10/)).toBeInTheDocument();
    expect(screen.queryByText(/Next due 2026-07-01/)).not.toBeInTheDocument();
    // The amount on that line is the occurrence's own too.
    expect(screen.getByText('-$1250.00')).toBeInTheDocument();
  });

  it('marks an unresolvable occurrence unavailable, not stale', async () => {
    mockGetScheduled.mockResolvedValue([
      schedule({
        id: 'st-inv',
        payeeName: 'Monthly ETF buy',
        payeeId: null,
        amount: -1000,
        currencyCode: 'CAD',
        isInvestment: true,
        effectiveAmount: null,
        effectiveAmountComplete: false,
        effectiveCurrencyCode: 'CAD',
      }),
    ]);
    await renderPanel();
    await waitFor(() =>
      expect(screen.getByText('Monthly ETF buy')).toBeInTheDocument(),
    );

    expect(screen.getByTestId('unknown-amount')).toBeInTheDocument();
    expect(screen.queryByText('-$1000.00')).not.toBeInTheDocument();
    expect(screen.queryByText('-$1500.00')).not.toBeInTheDocument();
  });

  it("lists the server's suggestions for this account only", async () => {
    mockGetBills.mockResolvedValue(
      suggestions(charge(), charge({ key: 'other', accountId: 'other-acc', payeeName: 'Gym' })),
    );
    await renderPanel();
    await waitFor(() => expect(screen.getByText('Netflix')).toBeInTheDocument());
    expect(screen.getByText('Possible recurring charges')).toBeInTheDocument();
    expect(screen.getByText('$-15.00')).toBeInTheDocument();
    expect(screen.queryByText('Gym')).not.toBeInTheDocument();
  });

  it('excludes scheduled bills from other accounts', async () => {
    mockGetScheduled.mockResolvedValue([schedule({ accountId: 'other-acc' })]);
    await renderPanel();
    await waitFor(() => expect(screen.getByText('Netflix')).toBeInTheDocument());
    expect(screen.queryByText('Landlord')).not.toBeInTheDocument();
    expect(screen.queryByText('Scheduled')).not.toBeInTheDocument();
  });

  it("asks the account-scoped detection for another user's joint account", async () => {
    mockGetRecurringCharges.mockResolvedValue([
      { payeeName: 'Shared gym', payeeId: 'g', currencyCode: 'CAD', frequency: 'monthly', currentAmount: 30 },
    ]);
    await act(async () => {
      render(<RecurringChargesPanel accountId="acc-1" isJoint />);
    });
    await waitFor(() => expect(screen.getByText('Shared gym')).toBeInTheDocument());
    expect(mockGetRecurringCharges).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'acc-1' }));
    expect(mockGetBills).not.toHaveBeenCalled();
  });

  it('shows the empty state when there is nothing to suggest', async () => {
    mockGetBills.mockResolvedValue(suggestions());
    mockGetScheduled.mockResolvedValue([]);
    await renderPanel();
    await waitFor(() =>
      expect(screen.getByText('No recurring charges detected on this account')).toBeInTheDocument(),
    );
  });

  it('opens the form filled from the suggestion and reloads on success', async () => {
    await renderPanel();
    await waitFor(() => expect(screen.getByText('Netflix')).toBeInTheDocument());

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Create a scheduled bill for Netflix'));
    });
    await waitFor(() => expect(screen.getByTestId('scheduled-form')).toBeInTheDocument());
    expect(mockFormProps).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'acc-1', payeeId: 'pay-netflix', amount: -15 }),
      'MONTHLY',
      '2026-07-01',
    );

    const before = mockGetBills.mock.calls.length;
    await act(async () => {
      fireEvent.click(screen.getByText('save-bill'));
    });
    await waitFor(() => expect(mockGetBills.mock.calls.length).toBeGreaterThan(before));
  });
});
