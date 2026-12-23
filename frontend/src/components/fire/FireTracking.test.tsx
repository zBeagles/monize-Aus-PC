import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import { annualSpending } from '@/lib/fire';
import type { FireProgressPoint, FireScenario } from '@/types/fire';
import { FireProgressCard } from './FireProgressCard';
import { FireSpendingFill } from './FireSpendingFill';
import { fireInputsFixture } from './fire-fixtures';

const getActualSpending = vi.fn();
const recordProgress = vi.fn();
vi.mock('@/lib/fire', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/fire')>()),
  fireApi: {
    getActualSpending: () => getActualSpending(),
    recordProgress: () => recordProgress(),
  },
}));

beforeEach(() => vi.clearAllMocks());

describe('annualSpending', () => {
  it('averages the months to a year, to the dollar', () => {
    expect(annualSpending([1000, 250.4], 12)).toBe(1250);
    expect(annualSpending([1000], 3)).toBe(4000);
    expect(annualSpending([], 12)).toBe(0);
  });
});

describe('FireSpendingFill', () => {
  const open = async (spending: unknown, hasMortgage = false) => {
    getActualSpending.mockResolvedValue(spending);
    const onUse = vi.fn();
    render(<FireSpendingFill hasMortgage={hasMortgage} onUse={onUse} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Work it out from my spending' }));
    });
    return onUse;
  };
  const spending = {
    window: { from: '2026-06-01', to: '2026-11-30', months: 6 },
    currency: 'AUD',
    categories: [
      { id: 'c-1', name: 'Groceries', total: 6000 },
      { id: null, name: 'Uncategorized', total: 500 },
    ],
    missingCurrencies: [],
  };

  it('uses only the ticked categories, scaled to a year', async () => {
    const onUse = await open(spending);
    expect(screen.getByText(/\(6 months\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Uncategorized/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Use .*12,?000/ }));
    expect(onUse).toHaveBeenCalledWith(12000);
    expect(screen.queryByText('Groceries')).toBeNull();
  });

  it('warns about home loan interest and names a currency with no rate', async () => {
    await open({ ...spending, missingCurrencies: ['JPY'] }, true);
    expect(screen.getByText(/home loan interest, because/)).toBeInTheDocument();
    expect(screen.getByText(/Spending in JPY is left out/)).toBeInTheDocument();
  });

  it('says so when there is no whole month', async () => {
    await open({ window: null });
    expect(screen.getByText('There is no whole month of transactions to work from yet.')).toBeInTheDocument();
  });

  it('says a failed load failed', async () => {
    getActualSpending.mockRejectedValue(new Error('down'));
    render(<FireSpendingFill hasMortgage={false} onUse={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Work it out from my spending' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Your spending could not be loaded');
  });
});

describe('FireProgressCard', () => {
  const scenario: FireScenario = {
    id: 's-1',
    name: 'Plan',
    inputs: fireInputsFixture(),
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
  };
  const point = (month: string, fireYear: number | null, assumptionsChanged = false): FireProgressPoint => ({
    month,
    fireYear,
    fundsRunOutYear: null,
    assumptionsChanged,
  });
  const show = async (points: FireProgressPoint[], notRecorded: unknown[] = []) => {
    recordProgress.mockResolvedValue({
      scenarios: [{ scenarioId: 's-1', name: 'Plan', points }],
      notRecorded,
    });
    await act(async () => {
      render(<FireProgressCard scenarios={[scenario]} selectedId="s-1" />);
    });
  };

  it('says how far the FIRE year moved and marks changed assumptions', async () => {
    await show([point('2026-10', 2040), point('2026-11', 2039), point('2026-12', 2038, true)]);
    expect(screen.getByRole('status')).toHaveTextContent(/from 2040 to 2038 since .*: 2 years sooner/);
    fireEvent.click(screen.getByRole('button', { name: 'Show history' }));
    expect(screen.getAllByText('Assumptions changed')).toHaveLength(1);
    expect(screen.getAllByText('Lasts')).toHaveLength(3);
  });

  it.each([
    [[point('2026-12', 2040)], /Recording started this month/],
    [[point('2026-11', 2040), point('2026-12', 2041)], /1 year later/],
    [[point('2026-11', 2040), point('2026-12', 2040)], /still 2040/],
    [[point('2026-11', null), point('2026-12', 2040)], /now reached in 2040/],
    [[point('2026-11', 2040), point('2026-12', null)], /no longer reached/],
    [[point('2026-11', null), point('2026-12', null)], /has not been reached since/],
  ])('describes the movement %#', async (points, text) => {
    await show(points);
    expect(screen.getByRole('status')).toHaveTextContent(text);
  });

  it('gives the reason a month was not recorded', async () => {
    await show([point('2026-11', 2040)], [{ scenarioId: 's-1', name: 'Plan', reason: 'ABC has no price.' }]);
    expect(screen.getByRole('alert')).toHaveTextContent('ABC has no price.');
  });

  it('says a failure is one, and records nothing without a saved scenario', async () => {
    recordProgress.mockRejectedValue(new Error('down'));
    const { rerender } = render(<FireProgressCard scenarios={[]} selectedId={null} />);
    expect(recordProgress).not.toHaveBeenCalled();
    await act(async () => {
      rerender(<FireProgressCard scenarios={[scenario]} selectedId="s-1" />);
    });
    expect(screen.getByRole('status')).toHaveTextContent('could not be recorded');
  });
});
