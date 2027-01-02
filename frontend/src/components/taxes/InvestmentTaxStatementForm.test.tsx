import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import { InvestmentTaxStatementForm, holdsSecurities } from './InvestmentTaxStatementForm';
import type { Account } from '@/types/account';
import type { Security } from '@/types/investment';
import type { InvestmentTaxStatement } from '@/types/investment-tax-statement';

const account = (over: Partial<Account>): Account =>
  ({
    id: 'acc-1',
    name: 'CommSec HIN 1',
    accountType: 'INVESTMENT',
    accountSubType: 'INVESTMENT_BROKERAGE',
    currencyCode: 'AUD',
    ...over,
  }) as Account;

const accounts = [
  account({}),
  account({ id: 'acc-cash', name: 'CommSec cash', accountSubType: 'INVESTMENT_CASH' }),
  account({ id: 'acc-bank', name: 'Everyday', accountType: 'CHEQUING', accountSubType: null as never }),
];
const securities = [
  { id: 'sec-1', symbol: 'VAS', name: 'Vanguard Australian Shares' } as Security,
];

vi.mock('@/lib/investment-tax-statements', () => ({
  investmentTaxStatementsApi: {
    readPdf: vi.fn().mockResolvedValue({
      amounts: { frankingCredits: 12.34, amitCostBaseIncrease: 30 },
      unclear: ['netCapitalGain'],
      financialYear: 2025,
      codes: [],
      text: 'VANGUARD AUSTRALIAN SHARES ETF (VAS)\nannual statement',
    }),
  },
}));

describe('InvestmentTaxStatementForm', () => {
  it('offers only the accounts that hold securities', () => {
    expect(accounts.filter(holdsSecurities).map((a) => a.id)).toEqual(['acc-1']);
  });

  it('sends the holding, the year and every figure, an empty one as zero', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <InvestmentTaxStatementForm
        statement={null}
        financialYear={2026}
        years={[2027, 2026, 2025]}
        holdingPairs={null}
        accounts={accounts}
        securities={securities}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Investment account (HIN)'));
    expect(screen.queryByRole('option', { name: /CommSec cash/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Everyday/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /CommSec HIN 1/ }));
    fireEvent.change(screen.getByLabelText('Security'), { target: { value: 'sec-1' } });
    const credits = screen.getByLabelText('13Q Franking credits');
    fireEvent.change(credits, { target: { value: '51.43' } });
    fireEvent.blur(credits);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'acc-1',
        securityId: 'sec-1',
        financialYear: 2026,
        frankingCredits: 51.43,
        frankedDistributions: 0,
        amitCostBaseDecrease: 0,
      }),
    );
  });

  it('loads a statement for editing and keeps its holding fixed', () => {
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
    render(
      <InvestmentTaxStatementForm
        statement={statement}
        financialYear={2026}
        years={[2027, 2026, 2025]}
        holdingPairs={null}
        accounts={accounts}
        securities={securities}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Investment account (HIN)')).toBeDisabled();
    expect(screen.getByLabelText('Security')).toBeDisabled();
    expect(screen.getByLabelText('13C Franked distributions')).toHaveValue('150.00');
  });

  it('labels a stock as a company dividend statement, item 11, and can be switched', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <InvestmentTaxStatementForm
        statement={null}
        financialYear={2026}
        years={[2027, 2026, 2025]}
        holdingPairs={null}
        accounts={accounts}
        securities={[{ id: 'sec-2', symbol: 'BHP', name: 'BHP Group', securityType: 'STOCK' } as Security]}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Investment account (HIN)'));
    fireEvent.click(screen.getByRole('option', { name: /CommSec HIN 1/ }));
    fireEvent.change(screen.getByLabelText('Security'), { target: { value: 'sec-2' } });
    expect(screen.getByLabelText('11S Unfranked dividends')).toBeInTheDocument();
    expect(screen.getByLabelText('11T Franked dividends')).toBeInTheDocument();
    expect(screen.getByLabelText('11U Franking credits')).toBeInTheDocument();
    expect(screen.getByLabelText('11V TFN amounts withheld')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Statement type'), { target: { value: 'trust' } });
    expect(screen.getByLabelText('13C Franked distributions')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ companyDividend: false }));
  });

  it('fills the figures and the security from a PDF, and says what it did not', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <InvestmentTaxStatementForm
        statement={null}
        financialYear={2026}
        years={[2027, 2026, 2025]}
        holdingPairs={null}
        accounts={accounts}
        securities={securities}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    const file = new File(['%PDF'], 'statement.pdf', { type: 'application/pdf' });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Fill from PDF', { selector: 'input' }), {
        target: { files: [file] },
      });
    });
    expect(screen.getByRole('status')).toHaveTextContent('Filled 2 figures');
    expect(screen.getByRole('status')).toHaveTextContent('Net capital gain');
    expect(screen.getByLabelText('Financial year')).toHaveValue('2025');
    // A year chosen by hand stays, and the PDF's difference is said.
    fireEvent.change(screen.getByLabelText('Financial year'), { target: { value: '2026' } });
    expect(screen.getByRole('status')).toHaveTextContent('FY2025');
    expect(screen.getByLabelText('Security')).toHaveValue('sec-1');
    fireEvent.click(screen.getByLabelText('Investment account (HIN)'));
    fireEvent.click(screen.getByRole('option', { name: /CommSec HIN 1/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ frankingCredits: 12.34, amitCostBaseIncrease: 30, companyDividend: false }),
    );
  });

  it('filters each picker by the other, and takes the year from the PDF', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <InvestmentTaxStatementForm
        statement={null}
        financialYear={2026}
        years={[2027, 2026, 2025]}
        holdingPairs={[{ accountId: 'acc-1', securityId: 'sec-1', financialYears: [2025, 2026] }]}
        accounts={[...accounts, account({ id: 'acc-2', name: 'Other HIN' })]}
        securities={[...securities, { id: 'sec-2', symbol: 'FAIR', name: 'Fair Fund' } as Security]}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Financial year')).toHaveValue('2026');
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Fill from PDF', { selector: 'input' }), {
        target: { files: [new File(['%PDF'], 's.pdf', { type: 'application/pdf' })] },
      });
    });
    expect(screen.getByLabelText('Financial year')).toHaveValue('2025');
    fireEvent.click(screen.getByLabelText('Investment account (HIN)'));
    expect(screen.queryByRole('option', { name: /Other HIN/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /CommSec HIN 1/ }));
    expect(screen.queryByRole('option', { name: /FAIR/ })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ financialYear: 2025 }));
  });

  it('offers a closed account and a deactivated security only where they were held', () => {
    render(
      <InvestmentTaxStatementForm
        statement={null}
        financialYear={2026}
        years={[2026]}
        holdingPairs={[{ accountId: 'acc-old', securityId: 'sec-gone', financialYears: [2025, 2026] }]}
        accounts={[
          account({ id: 'acc-old', name: 'Closed HIN', isClosed: true }),
          account({ id: 'acc-never', name: 'Unused HIN', isClosed: true }),
        ]}
        securities={[
          { id: 'sec-gone', symbol: 'OLD', name: 'Sold Fund', isActive: false } as Security,
          { id: 'sec-dead', symbol: 'DEAD', name: 'Never Held', isActive: false } as Security,
        ]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole('option', { name: /OLD/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /DEAD/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Investment account (HIN)'));
    expect(screen.getByRole('option', { name: /Closed HIN/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Unused HIN/ })).not.toBeInTheDocument();
  });

  it('offers only the accounts that held units in the chosen year', () => {
    render(
      <InvestmentTaxStatementForm
        statement={null}
        financialYear={2026}
        years={[2026, 2025]}
        holdingPairs={[
          { accountId: 'acc-1', securityId: 'sec-1', financialYears: [2025] },
          { accountId: 'acc-2', securityId: 'sec-1', financialYears: [2026] },
        ]}
        accounts={[...accounts, account({ id: 'acc-2', name: 'Moved To HIN' })]}
        securities={securities}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Investment account (HIN)'));
    expect(screen.getByRole('option', { name: /Moved To HIN/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /CommSec HIN 1/ })).not.toBeInTheDocument();
  });
});
