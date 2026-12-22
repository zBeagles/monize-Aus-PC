import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@/test/render';
import { DebtPayoffPlannerReport } from './DebtPayoffPlannerReport';

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({
      ...numberFormatMockDefaults(),
      formatCurrency: (n: number) => `$${n.toFixed(2)}`,
      formatPercent: (n: number) => `${n}%`,
      defaultCurrency: 'AUD',
    }),
  };
});
vi.mock('@/hooks/useFinancialToday', () => ({ useFinancialToday: () => '2026-01-15' }));

const mockGetAll = vi.fn();
vi.mock('@/lib/accounts', () => ({ accountsApi: { getAll: () => mockGetAll() } }));

const card = (over: Record<string, unknown>) => ({
  id: 'card',
  name: 'Visa',
  accountType: 'CREDIT_CARD',
  currencyCode: 'AUD',
  currentBalance: -1000,
  interestRate: 20,
  paymentAmount: 100,
  isClosed: false,
  ...over,
});

describe('DebtPayoffPlannerReport', () => {
  beforeEach(() => mockGetAll.mockReset());

  it('says so when nothing is owed', async () => {
    mockGetAll.mockResolvedValue([card({ currentBalance: 0 })]);
    render(<DebtPayoffPlannerReport />);
    expect(await screen.findByText(/owes money/)).toBeInTheDocument();
  });

  it('lists the debts in the payoff order with their dates', async () => {
    mockGetAll.mockResolvedValue([
      card({}),
      card({ id: 'store', name: 'Store card', interestRate: 29, currentBalance: -500 }),
    ]);
    render(<DebtPayoffPlannerReport />);
    await waitFor(() => expect(screen.getAllByTestId('order-row')).toHaveLength(2));
    expect(screen.getAllByTestId('order-row')[0]).toHaveTextContent('Store card');
    expect(screen.getByTestId('plan-AVALANCHE')).not.toHaveTextContent('Unknown');
  });

  it('withholds the debt-free date and names a debt with no repayment', async () => {
    mockGetAll.mockResolvedValue([card({ paymentAmount: null })]);
    render(<DebtPayoffPlannerReport />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Visa');
    expect(screen.getByTestId('plan-AVALANCHE')).toHaveTextContent('Unknown');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
