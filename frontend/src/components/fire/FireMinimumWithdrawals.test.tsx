import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { FireMinimumWithdrawals } from './FireMinimumWithdrawals';
import { fireInputsFixture } from './fire-fixtures';

const defaults = fireInputsFixture();
const show = () => fireEvent.click(screen.getByRole('button', { name: 'Show minimum withdrawal rates' }));

describe('FireMinimumWithdrawals', () => {
  it('keeps the rates folded away until asked for, then names each age group', () => {
    render(<FireMinimumWithdrawals inputs={defaults} onChange={vi.fn()} defaults={defaults} />);
    expect(screen.queryByLabelText('Under 65')).toBeNull();
    show();
    expect(screen.getByLabelText('Under 65')).toHaveValue('4.0000');
    expect(screen.getByLabelText('65 to 74')).toHaveValue('5.0000');
    expect(screen.getByLabelText('75 or older')).toHaveValue('6.0000');
  });

  it('changes one rate and leaves the others', () => {
    const onChange = vi.fn();
    render(<FireMinimumWithdrawals inputs={defaults} onChange={onChange} defaults={defaults} />);
    show();
    const field = screen.getByLabelText('65 to 74');
    fireEvent.change(field, { target: { value: '2.5' } });
    fireEvent.blur(field);
    expect(onChange).toHaveBeenLastCalledWith({
      ...defaults,
      superMinimumWithdrawals: [
        { fromAge: 0, rate: 0.04 },
        { fromAge: 65, rate: 0.025 },
        { fromAge: 75, rate: 0.06 },
      ],
    });
  });

  it('resets to the starting rates', () => {
    const onChange = vi.fn();
    const changed = { ...defaults, superMinimumWithdrawals: [{ fromAge: 0, rate: 0 }] };
    render(<FireMinimumWithdrawals inputs={changed} onChange={onChange} defaults={defaults} />);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Reset to the starting rates' }));
    expect(onChange).toHaveBeenCalledWith(defaults);
  });

  it('shows an older scenario the rates the server uses', () => {
    const older = fireInputsFixture();
    delete older.superMinimumWithdrawals;
    render(<FireMinimumWithdrawals inputs={older} onChange={vi.fn()} defaults={defaults} />);
    show();
    expect(screen.getByLabelText('Under 65')).toHaveValue('4.0000');
  });
});
