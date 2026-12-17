import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { InvestmentKindFilter } from './InvestmentKindFilter';

describe('InvestmentKindFilter', () => {
  it('marks the current kind pressed and reports a change', () => {
    const onChange = vi.fn();
    render(<InvestmentKindFilter value="all" onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Superannuation' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Superannuation' }));
    expect(onChange).toHaveBeenCalledWith('superannuation');
    fireEvent.click(screen.getByRole('button', { name: 'Other investments' }));
    expect(onChange).toHaveBeenCalledWith('investments');
  });
});
