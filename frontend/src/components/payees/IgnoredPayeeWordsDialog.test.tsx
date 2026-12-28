import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/render';
import { IgnoredPayeeWordsDialog } from './IgnoredPayeeWordsDialog';
import { payeesApi } from '@/lib/payees';

vi.mock('@/lib/payees', () => ({
  payeesApi: { getIgnoredTerms: vi.fn(), setIgnoredTerms: vi.fn() },
}));

describe('IgnoredPayeeWordsDialog', () => {
  beforeEach(() => {
    vi.mocked(payeesApi.getIgnoredTerms).mockResolvedValue(['EFTPOS']);
    vi.mocked(payeesApi.setIgnoredTerms).mockImplementation(async (terms) => terms);
  });

  it('adds and removes a word, saving the whole list', async () => {
    render(<IgnoredPayeeWordsDialog isOpen onClose={vi.fn()} />);
    await screen.findByText('EFTPOS');

    fireEvent.change(screen.getByLabelText('Word or phrase'), { target: { value: ' VISA ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByText('VISA');
    expect(payeesApi.setIgnoredTerms).toHaveBeenLastCalledWith(['EFTPOS', 'VISA']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove EFTPOS' }));
    await waitFor(() =>
      expect(payeesApi.setIgnoredTerms).toHaveBeenLastCalledWith(['VISA']),
    );
  });
});
