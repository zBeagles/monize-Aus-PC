import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import type { FireInputs } from '@/types/fire';
import { FireAssumptionsSection } from './FireAssumptionsSection';
import { fireInputsFixture } from './fire-fixtures';

function show(inputs: FireInputs = fireInputsFixture()) {
  const changed = vi.fn();
  function Form() {
    const [value, setValue] = useState(inputs);
    return (
      <FireAssumptionsSection
        inputs={value}
        defaults={fireInputsFixture()}
        onChange={(next) => {
          changed(next.safeWithdrawalRate);
          setValue(next);
        }}
      />
    );
  }
  render(<Form />);
  const field = screen.getByLabelText<HTMLInputElement>('Safe withdrawal rate');
  const type = (value: string) => {
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  };
  return { changed, field, type };
}

describe('the safe withdrawal rate', () => {
  it('takes a rate as a percentage', () => {
    const { changed, type } = show();
    type('3.5');
    expect(changed).toHaveBeenLastCalledWith(0.035);
  });

  it('never passes on a rate the server would refuse', () => {
    const { changed, field, type } = show();
    type('12');
    expect(Number(field.value)).toBe(10);
    type('0.5');
    expect(Number(field.value)).toBe(1);
    type('');
    expect(Number(field.value)).toBe(1);
    expect(changed.mock.calls.flat().every((rate) => rate >= 0.01 && rate <= 0.1)).toBe(true);
  });

  it('starts at the default for a scenario saved before it existed', () => {
    const { safeWithdrawalRate: _older, ...older } = fireInputsFixture();
    expect(Number(show(older).field.value)).toBe(4);
  });
});
