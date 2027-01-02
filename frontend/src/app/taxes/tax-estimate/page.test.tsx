import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import TaxEstimatePage from './page';
import type { TaxEstimate, TaxEstimateLines } from '@/types/tax-estimate';

const { get, save, saveRates, resetRates, members } = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(),
  saveRates: vi.fn(),
  resetRates: vi.fn(),
  members: { current: [] as Array<{ id: string; name: string }> },
}));

vi.mock('@/lib/tax-estimate', () => ({ taxEstimateApi: { get, save, saveRates, resetRates } }));
vi.mock('@/lib/categories', () => ({ categoriesApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/hooks/useHouseholdMembers', () => ({
  useHouseholdMembers: () => ({ members: members.current, loaded: true }),
}));
vi.mock('@/hooks/useFinancialToday', () => ({ useFinancialToday: () => '2026-12-31' }));
vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const lines = (part: Partial<TaxEstimateLines>): TaxEstimateLines => ({
  categoryIncome: 90000, statementIncome: 0, otherIncome: 0, netCapitalGain: 0, income: 90000,
  recordedDeductions: 0, otherDeductions: 0, standardDeductionTopUp: 0, taxableIncome: 90000,
  incomeTax: 17000, lowIncomeOffset: 0, medicareLevy: 1800, medicareSurcharge: 0, otherLevies: 0,
  foreignTaxOffset: 0, studyLoanRepayment: 0, totalTax: 18800, taxWithheld: 20000,
  tfnWithheld: 0, paygInstalments: 0, frankingCredits: 0, totalPaid: 20000, balance: -1200,
  ...part,
});

const answer = (part: Partial<TaxEstimate> = {}): TaxEstimate => ({
  financialYear: 2027,
  firstYear: 2025,
  rates: { brackets: [{ threshold: 18200, rate: 0.15 }], medicareLevyRate: 0.02, medicareLowerThreshold: 28011, custom: true },
  studyLoanIncluded: true,
  startDate: '2026-07-01',
  endDate: '2027-06-30',
  householdMemberId: null,
  saved: false,
  inputs: {
    withheldCategoryIds: [], extraTaxWithheld: 0, paygInstalments: 0, extraIncome: 0,
    netCapitalGain: 0, extraDeductions: 0, reportableSuper: 0, reportableFringeBenefits: 0,
    netInvestmentLoss: 0, privateHospitalCover: true, hasSpouse: false, spouseIncome: 0,
    dependentChildren: 0, studyLoan: false, studyLoanBalance: null, earnsWages: true,
    workRelatedDeductions: null, concessionalContributions: null, projectToFullYear: true,
  },
  estimate: lines({}),
  incomeTransactions: [],
  taxPaidTransactions: [],
  statements: [],
  division293: null,
  unavailable: null,
  projection: { daysElapsed: 184, daysInYear: 365 },
  ...part,
});

describe('TaxEstimatePage', () => {
  beforeEach(() => {
    members.current = [];
    get.mockReset().mockResolvedValue(answer());
    save.mockReset().mockResolvedValue(answer({ estimate: lines({ balance: 500 }) }));
  });

  it('shows a refund and says it is a projection', async () => {
    render(<TaxEstimatePage />);
    expect(await screen.findByText('Estimated refund')).toBeInTheDocument();
    expect(screen.getByText(/184 of 365 days/)).toBeInTheDocument();
    expect(
      screen.getByText(/assessed on a taxable income of \$90,000\.00.*threshold of \$28,011\.00/),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(2027, null);
  });

  it('saves the answers and shows the new figure', async () => {
    render(<TaxEstimatePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save and recalculate' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(2027, null, answer().inputs));
    expect(await screen.findByText('Estimated amount to pay')).toBeInTheDocument();
  });

  it('asks for the first person of a household', async () => {
    members.current = [{ id: 'm1', name: 'Alex' }];
    get.mockResolvedValue(answer({ householdMemberId: 'm1' }));
    render(<TaxEstimatePage />);
    expect(await screen.findByText('Estimated refund')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(2027, 'm1');
  });

  it('shows Division 293 apart from the bill, or says what is missing', async () => {
    get.mockResolvedValue(
      answer({ division293: { income: 260000, contributions: 30000, typed: false, recorded: 30000, tax: 4500 } }),
    );
    const first = render(<TaxEstimatePage />);
    expect(await screen.findByText('Division 293 tax')).toBeInTheDocument();
    expect(screen.getByText(/4,500\.00/)).toBeInTheDocument();
    first.unmount();
    get.mockResolvedValue(
      answer({ division293: { income: 260000, contributions: null, typed: false, recorded: null, tax: null } }),
    );
    render(<TaxEstimatePage />);
    expect(await screen.findByText(/contributions are not known/)).toBeInTheDocument();
  });

  it('lists the transactions behind taxable income, folded until opened', async () => {
    get.mockResolvedValue(
      answer({
        incomeTransactions: [
          { id: 'r1', transactionId: 'tx1', kind: 'income', date: '2026-07-15', payee: 'Acme Payroll', description: null, categoryName: 'Salary', amount: 5000 },
          { id: 'r2', transactionId: null, kind: 'deduction', date: '2026-08-01', payee: 'Union', description: 'Fees', categoryName: 'Dues', amount: -120 },
        ],
      }),
    );
    render(<TaxEstimatePage />);
    const toggle = await screen.findByRole('button', { name: /Transactions behind taxable income \(2\)/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Acme Payroll')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByText('Acme Payroll')).toBeInTheDocument();
    expect(screen.getByText('Union')).toBeInTheDocument();
    expect(screen.getByText(/5,000\.00/)).toBeInTheDocument();
  });

  it('sorts and filters the listed transactions', async () => {
    const row = (id: string, kind: 'income' | 'deduction', payee: string, amount: number) => ({
      id, transactionId: null, kind, date: `2026-07-0${id}`, payee, description: null, categoryName: kind, amount,
    });
    get.mockResolvedValue(
      answer({
        incomeTransactions: [row('1', 'income', 'Zed', 50), row('2', 'deduction', 'Amy', -10)],
      }),
    );
    render(<TaxEstimatePage />);
    fireEvent.click(await screen.findByRole('button', { name: /behind taxable income/ }));
    const payees = () =>
      screen.getAllByRole('row').slice(1).map((r) => r.children[1].textContent);
    expect(payees()).toEqual(['Zed', 'Amy']);
    fireEvent.click(screen.getByRole('button', { name: /^Payee/ }));
    expect(payees()).toEqual(['Amy', 'Zed']);
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'ze' } });
    expect(payees()).toEqual(['Zed']);
    expect(screen.getByText('Showing 1 of 2')).toBeInTheDocument();
    expect(screen.getByText(/Subtotal shown: .*50\.00/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'deduction' } });
    expect(payees()).toEqual(['Amy']);
  });

  it('lists what makes up the tax already paid', async () => {
    get.mockResolvedValue(
      answer({
        taxPaidTransactions: [
          { id: 'p1', transactionId: 'tx9', kind: 'withheld', date: '2026-07-15', payee: 'Acme Payroll', description: null, categoryName: 'PAYG', amount: 1200 },
          { id: 'p2', transactionId: null, kind: 'franking', date: '2027-06-30', payee: 'Big Bank', description: null, categoryName: 'Investment tax statement', amount: 30 },
        ],
      }),
    );
    render(<TaxEstimatePage />);
    fireEvent.click(await screen.findByRole('button', { name: /behind tax already paid \(2\)/ }));
    expect(screen.getByText('Subtotal shown: $1,230.00')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View' }).map((a) => a.getAttribute('href'))).toEqual([
      '/transactions?targetTransactionId=tx9',
      '/taxes/investment-tax-statements',
    ]);
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'franking' } });
    expect(screen.queryByText('Acme Payroll')).not.toBeInTheDocument();
    expect(screen.getByText('Big Bank')).toBeInTheDocument();
  });

  it('folds the tax already paid section under its heading', async () => {
    render(<TaxEstimatePage />);
    const heading = await screen.findByRole('button', { name: /^Already paid/ });
    expect(heading).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(heading);
    expect(heading).toHaveAttribute('aria-expanded', 'false');
    expect(heading).toHaveTextContent('$20,000.00');
  });

  it('lists each investment tax statement with its labelled figures', async () => {
    const amounts = {
      nonPrimaryProductionIncome: 0, frankedDistributions: 100, frankingCredits: 30,
      tfnAmountsWithheld: 0, netCapitalGain: 0, totalCapitalGains: 0, assessableForeignIncome: 0,
      otherNetForeignIncome: 0, foreignIncomeTaxOffset: 0, amitCostBaseIncrease: 0, amitCostBaseDecrease: 0,
    };
    get.mockResolvedValue(
      answer({ statements: [{ id: 's1', security: 'Big ETF', account: 'Broker', companyDividend: false, amounts }] }),
    );
    render(<TaxEstimatePage />);
    fireEvent.click(await screen.findByRole('button', { name: /Investment tax statements included \(1\)/ }));
    expect(screen.getByRole('columnheader', { name: '13Q Franking credits' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /TFN/ })).not.toBeInTheDocument();
    expect(screen.getByText('Big ETF')).toBeInTheDocument();
  });

  it('shows the reason instead of a figure when there is none', async () => {
    get.mockResolvedValue(
      answer({ estimate: null, unavailable: { status: 'missingRates', currencies: ['USD'] } }),
    );
    render(<TaxEstimatePage />);
    expect(await screen.findByText(/no exchange rate into AUD \(USD\)/)).toBeInTheDocument();
  });

  it('offers every year back to the first record', async () => {
    render(<TaxEstimatePage />);
    await screen.findByText('Estimated refund');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['FY2027', 'FY2026', 'FY2025']);
  });

  it("saves and resets the year's brackets", async () => {
    saveRates.mockResolvedValue(answer());
    resetRates.mockResolvedValue(answer());
    render(<TaxEstimatePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save brackets' }));
    await waitFor(() =>
      expect(saveRates).toHaveBeenCalledWith(2027, null, {
        brackets: [{ threshold: 18200, rate: 0.15 }],
        medicareLevyRate: 0.02,
        medicareLowerThreshold: 28011,
      }),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use the standard brackets' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Use the standard brackets' }));
    await waitFor(() => expect(resetRates).toHaveBeenCalledWith(2027, null));
  });
});
