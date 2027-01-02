import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, within } from '@/test/render';
import toast from 'react-hot-toast';
import type { InvestmentTaxStatement } from '@/types/investment-tax-statement';
import InvestmentTaxStatementsPage from './page';

vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/lib/logger', () => ({
  createLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/hooks/useFinancialToday', () => ({ useFinancialToday: () => '2026-12-20' }));

const PAYLOAD = { accountId: 'acc-1', securityId: 'sec-1', financialYear: 2026, frankingCredits: 51.43 };
// The form is loaded through dynamic(); a stub shows what the page handed it.
vi.mock('next/dynamic', () => ({
  default: () =>
    function FormStub(props: any) {
      return (
        <div data-testid="statement-form">
          <span data-testid="year">{props.financialYear}</span>
          {props.statement && <span data-testid="editing">{props.statement.securitySymbol}</span>}
          <button type="button" onClick={() => props.onSubmit(PAYLOAD).catch(() => {})}>
            Submit stub
          </button>
        </div>
      );
    },
}));

const mockList = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockRemove = vi.fn();
vi.mock('@/lib/investment-tax-statements', () => ({
  investmentTaxStatementsApi: {
    list: (...args: unknown[]) => mockList(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
    remove: (...args: unknown[]) => mockRemove(...args),
    holdingPairs: () => Promise.resolve([]),
  },
}));
vi.mock('@/lib/accounts', () => ({ accountsApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/lib/investments', () => ({ investmentsApi: { getSecurities: vi.fn().mockResolvedValue([]) } }));

const statement = {
  id: 's-1',
  accountId: 'acc-1',
  accountName: 'CommSec HIN 1',
  currencyCode: 'AUD',
  securityId: 'sec-1',
  securitySymbol: 'VAS',
  securityName: 'Vanguard Australian Shares',
  financialYear: 2026,
  nonPrimaryProductionIncome: 40,
  frankedDistributions: 150,
  frankingCredits: 51.43,
  tfnAmountsWithheld: 0,
  netCapitalGain: 20,
  totalCapitalGains: 40,
  assessableForeignIncome: 5,
  otherNetForeignIncome: 5,
  foreignIncomeTaxOffset: 0.75,
  amitCostBaseIncrease: 0,
  amitCostBaseDecrease: 12.5,
} as InvestmentTaxStatement;

describe('InvestmentTaxStatementsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue([statement]);
  });

  it('opens on last financial year and lists its statements', async () => {
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    // 20 December 2026 is in FY2027 with a July start: last year is FY2026.
    expect(mockList).toHaveBeenCalledWith(2026);
    expect(await screen.findByText('VAS')).toBeInTheDocument();
  });

  it('shows the empty state for a year with none, and loads another year when picked', async () => {
    mockList.mockResolvedValue([]);
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    expect(await screen.findByText('No tax statements for FY2026')).toBeInTheDocument();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Financial year'), { target: { value: '2025' } });
    });
    expect(mockList).toHaveBeenLastCalledWith(2025);
  });

  it('creates a statement for the chosen year and reloads', async () => {
    mockCreate.mockResolvedValue(statement);
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'New Statement' })[0]);
    });
    expect(screen.getByTestId('year')).toHaveTextContent('2026');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Submit stub' }));
    });
    expect(mockCreate).toHaveBeenCalledWith(PAYLOAD);
    expect(toast.success).toHaveBeenCalledWith('Tax statement saved');
    expect(mockList).toHaveBeenCalledTimes(2);
  });

  it('sends only the figures on an edit', async () => {
    mockUpdate.mockResolvedValue(statement);
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Edit VAS in CommSec HIN 1' }));
    });
    expect(screen.getByTestId('editing')).toHaveTextContent('VAS');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Submit stub' }));
    });
    expect(mockUpdate).toHaveBeenCalledWith('s-1', { frankingCredits: 51.43 });
  });

  it('reports a failed save and keeps the form open', async () => {
    mockCreate.mockRejectedValue(new Error('boom'));
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'New Statement' })[0]);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Submit stub' }));
    });
    expect(toast.error).toHaveBeenCalled();
    expect(screen.getByTestId('statement-form')).toBeInTheDocument();
  });

  it('deletes a statement after confirming', async () => {
    mockRemove.mockResolvedValue(undefined);
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Delete VAS in CommSec HIN 1' }));
    });
    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    });
    expect(mockRemove).toHaveBeenCalledWith('s-1');
    await waitFor(() => expect(screen.queryByText('VAS')).not.toBeInTheDocument());
  });

  it('reports a failed load', async () => {
    mockList.mockRejectedValue(new Error('down'));
    await act(async () => {
      render(<InvestmentTaxStatementsPage />);
    });
    expect(toast.error).toHaveBeenCalled();
  });

  it('offers every financial year back to FY2000', async () => {
    mockList.mockResolvedValue([]);
    render(<InvestmentTaxStatementsPage />);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    expect(screen.getByRole('option', { name: 'FY2000' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'FY1999' })).not.toBeInTheDocument();
  });
});
