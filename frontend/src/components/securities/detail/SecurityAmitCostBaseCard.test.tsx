import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { investmentTaxStatementsApi } from '@/lib/investment-tax-statements';
import type { SecurityDetail } from '@/types/investment';
import { SecurityAmitCostBaseCard } from './SecurityAmitCostBaseCard';

vi.mock('@/lib/investment-tax-statements', () => ({
  investmentTaxStatementsApi: { securityCostBase: vi.fn() },
}));
vi.mock('@/hooks/useNumberFormat', async () => {
  const { numberFormatMockDefaults } = await import('@/test/number-format-mock');
  return {
    useNumberFormat: () => ({
      ...numberFormatMockDefaults(),
      defaultCurrency: 'AUD',
      formatCurrency: (n: number) => `$${n.toFixed(2)}`,
    }),
  };
});

const securityCostBase = vi.mocked(investmentTaxStatementsApi.securityCostBase);

const detail = {
  security: { id: 'sec-1', currencyCode: 'AUD' },
  accounts: [
    { accountId: 'acc-1', accountName: 'CommSec', costBasis: 9962.5, marketValue: 11000, gainLoss: 1037.5 },
  ],
} as unknown as SecurityDetail;

const statement = {
  id: 's-1',
  accountName: 'CommSec',
  financialYear: 2026,
  amitCostBaseIncrease: 0,
  amitCostBaseDecrease: 37.5,
  returnOfCapitalInYear: true,
};

describe('SecurityAmitCostBaseCard', () => {
  beforeEach(() => securityCostBase.mockReset());

  it('shows the cost base before and after AMIT and the gain if sold', async () => {
    securityCostBase.mockResolvedValue({
      statements: [statement],
      accounts: [{ accountId: 'acc-1', amitEffect: -37.5 }],
    } as never);
    render(<SecurityAmitCostBaseCard detail={detail} />);
    expect(await screen.findByText('$10000.00')).toBeInTheDocument();
    expect(screen.getByText('$9962.50')).toBeInTheDocument();
    expect(screen.getByText('$1037.50')).toBeInTheDocument();
    expect(screen.getByText('FY2026')).toBeInTheDocument();
    expect(screen.getByText(/reduced twice/)).toBeInTheDocument();
  });

  it('points to the statements page when none is recorded', async () => {
    securityCostBase.mockResolvedValue({ statements: [], accounts: [] });
    render(<SecurityAmitCostBaseCard detail={detail} />);
    expect(await screen.findByText(/No tax statement is recorded/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Investment Tax Statements' })).toHaveAttribute(
      'href',
      '/taxes/investment-tax-statements',
    );
  });

  it('says the read failed and retries', async () => {
    securityCostBase.mockRejectedValueOnce(new Error('x'));
    securityCostBase.mockResolvedValue({ statements: [], accounts: [] });
    render(<SecurityAmitCostBaseCard detail={detail} />);
    expect(await screen.findByText('Failed to load the tax statements')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(/No tax statement is recorded/)).toBeInTheDocument();
  });
});
