import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/render';
import SuperannuationPage from './page';

vi.mock('@/components/auth/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/hooks/useFinancialToday', () => ({ useFinancialToday: () => '2026-12-06' }));

const getSummary = vi.fn();
const getCarryForward = vi.fn();
const setCarryForward = vi.fn().mockResolvedValue(undefined);
vi.mock('@/lib/superannuation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/superannuation')>()),
  superannuationApi: {
    getSummary: (...args: unknown[]) => getSummary(...args),
    getCarryForward: (...args: unknown[]) => getCarryForward(...args),
    setCarryForward: (...args: unknown[]) => setCarryForward(...args),
    getSettings: vi.fn().mockResolvedValue({
      concessionalCap: 32500,
      nonConcessionalCap: 130000,
      currencyCode: 'AUD',
      employerCategoryId: null,
      salarySacrificeCategoryId: null,
      personalConcessionalCategoryId: null,
      nonConcessionalCategoryId: null,
      feesCategoryId: null,
      insuranceCategoryId: null,
      taxCategoryId: null,
      saved: false,
    }),
    listFunds: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock('@/lib/accounts', () => ({ accountsApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/lib/household-members', () => ({ householdMembersApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/lib/categories', () => ({ categoriesApi: { getAll: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/lib/exchange-rates', () => ({ exchangeRatesApi: { getCurrencies: vi.fn().mockResolvedValue([]) } }));

const summary = (financialYear: number) => ({
  financialYear,
  startDate: `${financialYear - 1}-07-01`,
  endDate: `${financialYear}-06-30`,
  currencyCode: 'AUD',
  unconfiguredRoles: ['employer', 'fees'],
  funds: [],
  groups: [],
  people: [
    {
      householdMemberId: null,
      name: null,
      fundIds: [],
      concessional: { cap: 32500, total: 0, knownSubtotal: 0, remaining: 32500, excludedAccountIds: [] },
      nonConcessional: { cap: 130000, total: 0, knownSubtotal: 0, remaining: 130000, excludedAccountIds: [] },
    },
  ],
});

describe('SuperannuationPage', () => {
  beforeEach(() => {
    getCarryForward.mockReset().mockImplementation(async (year: number) => ({
      financialYear: year,
      currencyCode: 'AUD',
      applies: true,
      people: [
        {
          householdMemberId: null,
          cap: 32500,
          balance: null,
          eligible: null,
          years: [{ financialYear: year - 1, unused: null, stated: null }],
          carried: null,
          knownCarried: 0,
          availableCap: null,
          balanceNeeded: [],
          contributed: null,
        },
      ],
    }));
    getSummary.mockReset().mockImplementation(async (year: number) => summary(year));
  });

  it("opens on the current superannuation year and steps between years", async () => {
    render(<SuperannuationPage />);
    expect(await screen.findByText('2026-27 financial year')).toBeInTheDocument();
    expect(getSummary).toHaveBeenCalledWith(2027);
    expect(screen.getByText(/Nothing is counted for Employer \(SG\) and Fees/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(await screen.findByText('2025-26 financial year')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next year' }));
    await waitFor(() => expect(getSummary).toHaveBeenLastCalledWith(2027));
  });

  it('saves a stated balance and contributions for the year shown', async () => {
    render(<SuperannuationPage />);
    expect(await screen.findByText(/How much more you can use is not known/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Total super balance on 30 June 2026'), {
      target: { value: '400000' },
    });
    fireEvent.change(screen.getByLabelText('Contributions in FY2026'), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save unused cap' }));
    await waitFor(() => expect(setCarryForward).toHaveBeenCalledTimes(2));
    expect(setCarryForward).toHaveBeenNthCalledWith(1, {
      householdMemberId: null,
      kind: 'balance',
      financialYear: 2027,
      amount: 400000,
    });
    expect(setCarryForward).toHaveBeenNthCalledWith(2, {
      householdMemberId: null,
      kind: 'contributions',
      financialYear: 2026,
      amount: 5000,
    });
  });
});
