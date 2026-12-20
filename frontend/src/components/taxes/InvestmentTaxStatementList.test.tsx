import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { InvestmentTaxStatementList } from './InvestmentTaxStatementList';
import type { InvestmentTaxStatement } from '@/types/investment-tax-statement';

vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({
      ...numberFormatMockDefaults(),
      formatCurrency: (n: number) => `$${n.toFixed(2)}`,
    }),
  };
});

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
  amitCostBaseIncrease: 2.5,
  amitCostBaseDecrease: 12.5,
  adjustmentTransactionId: 'it-1',
  returnOfCapitalInYear: false,
} as InvestmentTaxStatement;

describe('InvestmentTaxStatementList', () => {
  it('shows each holding with its figures and its net cost base change', () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<InvestmentTaxStatementList statements={[statement]} onEdit={onEdit} onDelete={onDelete} />);
    expect(screen.getByText('VAS')).toBeInTheDocument();
    expect(screen.getByText('CommSec HIN 1')).toBeInTheDocument();
    expect(screen.getByText('$51.43')).toBeInTheDocument();
    expect(screen.getByText('$-10.00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit VAS in CommSec HIN 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete VAS in CommSec HIN 1' }));
    expect(onEdit).toHaveBeenCalledWith(statement);
    expect(onDelete).toHaveBeenCalledWith(statement);
  });

  it('warns of a double count when the holding also has a return of capital that year', () => {
    const { rerender } = render(
      <InvestmentTaxStatementList statements={[statement]} onEdit={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(screen.queryByText(/may be reduced twice/)).not.toBeInTheDocument();
    rerender(
      <InvestmentTaxStatementList
        statements={[{ ...statement, returnOfCapitalInYear: true }]}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText(/may be reduced twice/)).toBeInTheDocument();
  });
});
