import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { FireAgePensionSection } from './FireAgePensionSection';
import { FireTaxSection } from './FireTaxSection';
import { fireInputsFixture } from './fire-fixtures';
import { withRuleDefaults } from '@/lib/fire';
import type { FireInputs } from '@/types/fire';

const defaults = fireInputsFixture();
const pension = defaults.agePension!;
const unlinked = { accounts: null, linkedOtherAssets: null, superFunds: [] };

function older(): FireInputs {
  const inputs = fireInputsFixture();
  delete inputs.superAccumulationTaxRate;
  delete inputs.transferBalanceCap;
  delete inputs.superMinimumWithdrawals;
  delete inputs.capitalGains;
  delete inputs.agePension;
  return inputs;
}

describe('FireAgePensionSection', () => {
  it('keeps the thresholds folded away until asked for', () => {
    render(<FireAgePensionSection inputs={defaults} onChange={vi.fn()} defaults={defaults} {...unlinked} />);
    expect(screen.queryByText('Full pension with supplements')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show rates and thresholds' }));
    expect(screen.getByText('Full pension with supplements')).toBeInTheDocument();
    expect(screen.getByDisplayValue(/32,?180\.20/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide rates and thresholds' }));
    expect(screen.queryByText('Full pension with supplements')).toBeNull();
  });

  it("shows a couple the couple's figures and changes only those", () => {
    const onChange = vi.fn();
    const couple = { ...defaults, people: [defaults.people[0], defaults.people[0]] };
    render(<FireAgePensionSection inputs={couple} onChange={onChange} defaults={defaults} {...unlinked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show rates and thresholds' }));
    const field = screen.getByLabelText('Full pension with supplements');
    fireEvent.change(field, { target: { value: '50000' } });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        agePension: { ...pension, couple: { ...pension.couple, maximumRate: 50000 } },
      }),
    );
  });

  it('resets the thresholds but keeps what the household owns', () => {
    const onChange = vi.fn();
    const changed = {
      ...defaults,
      agePension: { ...pension, homeowner: false, otherAssets: 5000, qualifyingAge: 70, assetsTaper: 0.1 },
    };
    render(<FireAgePensionSection inputs={changed} onChange={onChange} defaults={defaults} {...unlinked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show rates and thresholds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to the starting figures' }));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ agePension: { ...pension, homeowner: false, otherAssets: 5000 } }),
    );
  });

  it('hides everything but the switch when the pension is left out', () => {
    const off = { ...defaults, agePension: { ...pension, applies: false } };
    const onChange = vi.fn();
    render(<FireAgePensionSection inputs={off} onChange={onChange} defaults={defaults} {...unlinked} />);
    expect(screen.queryByRole('button', { name: 'Show rates and thresholds' })).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Include the Age Pension' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ agePension: pension }));
  });
});

describe('FireTaxSection rules', () => {
  it('switches indexation off and hides the minimum tax with it', () => {
    const onChange = vi.fn();
    const { rerender } = render(<FireTaxSection inputs={defaults} onChange={onChange} defaults={defaults} />);
    expect(screen.getByText('Minimum tax on gains from 1 July 2027')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Use inflation indexation from 1 July 2027' }));
    const next = onChange.mock.lastCall![0] as FireInputs;
    expect(next.capitalGains).toEqual({ indexationFrom2027: false, minimumTaxRate: 0.3 });
    rerender(<FireTaxSection inputs={next} onChange={onChange} defaults={defaults} />);
    expect(screen.queryByText('Minimum tax on gains from 1 July 2027')).toBeNull();
  });

  it('shows a scenario saved before the rules existed the rates the server uses', () => {
    render(<FireTaxSection inputs={older()} onChange={vi.fn()} defaults={defaults} />);
    expect(screen.getByLabelText('Tax on super earnings before retirement')).toHaveValue('15.0000');
  });
});

describe('withRuleDefaults', () => {
  it('fills only what an older scenario lacks', () => {
    expect(withRuleDefaults(older(), defaults)).toEqual(defaults);
    const chosen = { ...defaults, superAccumulationTaxRate: 0 };
    expect(withRuleDefaults(chosen, defaults)).toEqual(chosen);
  });
});
