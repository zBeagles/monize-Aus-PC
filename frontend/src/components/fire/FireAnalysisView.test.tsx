import { useState } from 'react';
import { AxiosError, type AxiosResponse } from 'axios';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@/test/render';
import type { FireAnalysis, FireInputs } from '@/types/fire';
import { FireAnalysisView } from './FireAnalysisView';
import { FireLifeStages } from './FireLifeStages';
import { fireInputsFixture } from './fire-fixtures';

const analyse = vi.fn();
vi.mock('@/lib/fire', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/fire')>()),
  fireApi: { analyse: (...a: unknown[]) => analyse(...a) },
}));

const lasts = (endBalance: number) => ({ ranOutYear: null, ranOutAge: null, endBalance });
const runsOut = (ranOutYear: number, ranOutAge: number) => ({ ranOutYear, ranOutAge, endBalance: 0 });

function analysisFixture(overrides: Partial<FireAnalysis> = {}): FireAnalysis {
  return {
    retireYear: 2035,
    retireAge: 50,
    endYear: 2075,
    expected: runsOut(2073, 88),
    crashes: [
      { crashYear: 2035, ...runsOut(2054, 69) },
      { crashYear: 2040, ...lasts(1234) },
    ],
    inflationShock: runsOut(2060, 75),
    history: {
      firstYear: 1950,
      lastYear: 2024,
      sequences: [
        { marketYear: 1950, ...lasts(900000) },
        { marketYear: 1969, ...runsOut(2069, 84) },
        { marketYear: 1970, ...runsOut(2061, 76) },
      ],
    },
    random: {
      runs: 1000,
      lasted: 999,
      medianRanOutAge: 79,
      bands: [{ year: 2035, low: 1, middle: 2, high: 3 }],
      ratesByChance: [
        { chance: 0.99, rate: 0.0289, spending: 28322 },
        { chance: 0.8, rate: null, spending: null },
      ],
      untilPreservation: null,
    },
    targets: {
      extraSavingsAYear: 2575,
      extraToday: 19422,
      plannedSpending: 60000,
      mostSpending: 59210,
      fireNumber: 1000000,
      withdrawalRate: { rate: 0.0604, spending: 59210 },
      pastMarketsRate: { rate: 0.0412, spending: 40376 },
      plannedRate: { rate: 0.0612, spending: 60000 },
      expectedThen: 980000,
      heldNow: 450000,
      coast: { year: 2033, balance: 870000 },
    },
    ...overrides,
  };
}

async function run(analysis: FireAnalysis | null) {
  analyse.mockResolvedValue({ analysis, currency: 'AUD' });
  const view = render(<FireAnalysisView inputs={fireInputsFixture()} />);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Run analysis' }));
  });
  return view;
}

describe('FireAnalysisView', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks for the FIRE year with the starting settings and shows each answer', async () => {
    await run(analysisFixture());
    expect(analyse).toHaveBeenCalledWith(fireInputsFixture(), null, {
      crashFall: 0.3,
      shareOfShares: 0.7,
      volatility: 0.12,
    });
    expect(screen.getByText(/runs out in 2073 at 88/)).toBeInTheDocument();
    expect(screen.getByText(/^6\.04%, or .*59,210.* a year$/)).toBeInTheDocument();
    expect(screen.getByText(/^4\.12%, or .*40,376.* a year$/)).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();
    expect(screen.getByText(/^2033, with .*870,000/)).toBeInTheDocument();
    expect(screen.getByText('The year you stop (2035)')).toBeInTheDocument();
    expect(screen.getByText('5 years after (2040)')).toBeInTheDocument();
    expect(screen.getByText('The money lasted in 1 of 3 past periods.')).toBeInTheDocument();
    // One failed run in a thousand is not rounded up to certainty.
    expect(screen.getByText(/lasted in 99\.9% of 1,000 random runs/)).toBeInTheDocument();
  });

  it('ties the withdrawal rate to the chance of lasting', async () => {
    await run(analysisFixture());
    const cells = (chance: string) =>
      Array.from(screen.getByText(chance).closest('tr')!.cells, (cell) => cell.textContent);
    expect(cells('99%')).toEqual(['99%', '2.9%', expect.stringContaining('28,322')]);
    expect(cells('80%')).toEqual(['80%', 'Not available', 'Not available']);
  });

  it('lists the past start that ran out first at the top', async () => {
    await run(analysisFixture());
    const starts = screen.getAllByText(/^Starting in/).map((e) => e.textContent);
    expect(starts).toEqual(['Starting in 1970', 'Starting in 1969', 'Starting in 1950']);
  });

  it('tells no amount being enough from no working years and nothing more', async () => {
    const targets = analysisFixture().targets;
    const { unmount } = await run(
      analysisFixture({
        expected: lasts(0),
        targets: { ...targets, extraSavingsAYear: null, extraToday: 0, coast: null },
      }),
    );
    expect(screen.getByText('No working years left')).toBeInTheDocument();
    expect(screen.getByText('Nothing more')).toBeInTheDocument();
    expect(screen.getByText('Not before you stop')).toBeInTheDocument();
    unmount();
    await run(
      analysisFixture({
        targets: { ...targets, extraSavingsAYear: null, extraToday: null, mostSpending: null, fireNumber: null,
          withdrawalRate: { rate: null, spending: null },
          pastMarketsRate: { rate: null, spending: null },
        },
      }),
    );
    expect(screen.getAllByText('No amount up to 10 million is enough').length).toBe(4);
    // The most spending and both of the plan's own rates.
    expect(screen.getAllByText('Not even with no spending').length).toBe(3);
  });

  it('shows the inflation shock with the crashes', async () => {
    await run(analysisFixture());
    expect(screen.getByText('Inflation shock from the year you stop (2035)').closest('tr')).toHaveTextContent(
      'Runs out in 2060, at 75',
    );
  });

  it("lists the planned spending with its chance of lasting", async () => {
    await run(analysisFixture());
    const row = screen.getByText('99.9% (your planned spending)').closest('tr')!;
    expect(row).toHaveTextContent('6.1%');
    // 99.9% is the highest chance, so it leads the table.
    expect(row.previousElementSibling).toBeNull();
    expect(row.nextElementSibling).toHaveTextContent('99%');
  });

  it('puts a less likely planned spending below the safer chances', async () => {
    await run(analysisFixture({ random: { ...analysisFixture().random, lasted: 735 } }));
    const row = screen.getByText('73.5% (your planned spending)').closest('tr')!;
    expect(row.previousElementSibling).toHaveTextContent('80%');
    expect(row.nextElementSibling).toBeNull();
  });

  it('has no preservation table when super is already open', async () => {
    await run(analysisFixture());
    expect(screen.queryByText(/until preservation age/)).toBeNull();
  });

  it('adds a table for the years before super can be reached', async () => {
    const { random } = analysisFixture();
    await run(
      analysisFixture({
        random: {
          ...random,
          untilPreservation: { year: 2040, lasted: 900, ratesByChance: [{ chance: 0.5, rate: 0.07, spending: 70000 }] },
        },
      }),
    );
    expect(screen.getByText(/until preservation age \(2040\)/)).toBeInTheDocument();
    expect(screen.getByText('90.0% (your planned spending)').closest('tr')).toHaveTextContent('6.1%');
    expect(screen.getByText('50%').closest('tr')).toHaveTextContent('7.0%');
  });

  it('says when no past period is long enough', async () => {
    await run(analysisFixture({ history: { firstYear: 1950, lastYear: 2024, sequences: [] },
        targets: { ...analysisFixture().targets, pastMarketsRate: null } }));
    expect(screen.getByText(/no past period is long enough/)).toBeInTheDocument();
    expect(screen.getByText('No past period is long enough')).toBeInTheDocument();
  });

  it('asks for a year when the plan never reaches FIRE', async () => {
    await run(null);
    expect(screen.getByText(/there is no year to test/)).toBeInTheDocument();
  });

  it('marks results as out of date once the assumptions change', async () => {
    const { rerender } = await run(analysisFixture());
    expect(screen.queryByText(/Something has changed/)).toBeNull();
    rerender(<FireAnalysisView inputs={{ ...fireInputsFixture(), annualExpenses: 1 }} />);
    expect(screen.getByText(/Something has changed/)).toBeInTheDocument();
  });

  it("shows the server's reason for a refusal, and says any other failure", async () => {
    const refusal = new AxiosError('bad');
    refusal.response = { status: 400, data: { message: 'Choose a year to stop work' } } as AxiosResponse;
    analyse.mockRejectedValueOnce(refusal).mockRejectedValueOnce(new Error('down'));
    render(<FireAnalysisView inputs={fireInputsFixture()} />);
    const button = screen.getByRole('button', { name: 'Run analysis' });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a year to stop work');
    await act(async () => {
      fireEvent.click(button);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('The analysis could not be run');
  });

  it('waits for a complete return mix', () => {
    const inputs = fireInputsFixture();
    render(
      <FireAnalysisView inputs={{ ...inputs, returnMix: { ...inputs.returnMix, unrealisedGains: 0 } }} />,
    );
    expect(screen.getByRole('button', { name: 'Run analysis' })).toBeDisabled();
  });
});

describe('FireLifeStages', () => {
  it('edits part-time work and one-off amounts on the scenario', () => {
    let latest: FireInputs = fireInputsFixture();
    function Harness() {
      const [inputs, setInputs] = useState(latest);
      latest = inputs;
      return <FireLifeStages inputs={inputs} onChange={setInputs} startYear={2026} />;
    }
    render(<Harness />);
    const type = (label: string, value: string) => {
      const field = screen.getByLabelText(label);
      fireEvent.change(field, { target: { value } });
      fireEvent.blur(field);
    };
    type('Years of part-time work', '3');
    type('Part-time pay a year, before tax', '40000');
    fireEvent.click(screen.getByRole('button', { name: 'Add a one-off amount' }));
    type('Description', 'Downsizing');
    type('Amount', '300000');
    type('Year', '2040');
    expect(latest.partTimeYears).toBe(3);
    expect(latest.people[0].partTimeSalary).toBe(40000);
    expect(latest.oneOffAmounts).toEqual([{ label: 'Downsizing', year: 2040, amount: 300000 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Downsizing' }));
    expect(latest.oneOffAmounts).toEqual([]);
  });
});
