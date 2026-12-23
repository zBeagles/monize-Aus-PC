import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@/test/render';
import { CloseAccountDialog } from './CloseAccountDialog';

vi.mock('@/hooks/useFinancialToday', () => ({ useFinancialToday: () => '2026-03-15' }));
vi.mock('@/components/ui/DateInput', () => ({
  DateInput: ({ label, value, onDateChange }: any) => (
    <input aria-label={label} value={value} onChange={(e) => onDateChange(e.target.value)} />
  ),
}));

describe('CloseAccountDialog', () => {
  const onConfirm = vi.fn();
  beforeEach(() => {
    onConfirm.mockClear();
    render(<CloseAccountDialog message="Close it?" isClosing={false} onConfirm={onConfirm} onCancel={vi.fn()} />);
  });

  it('closes as of today unless another day is chosen', () => {
    expect(screen.getByLabelText('Date closed')).toHaveValue('2026-03-15');
    fireEvent.click(screen.getByRole('button', { name: 'Close Account' }));
    expect(onConfirm).toHaveBeenCalledWith('2026-03-15');
  });

  it('closes as of the chosen day', () => {
    fireEvent.change(screen.getByLabelText('Date closed'), { target: { value: '2024-06-30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close Account' }));
    expect(onConfirm).toHaveBeenCalledWith('2024-06-30');
  });
});
