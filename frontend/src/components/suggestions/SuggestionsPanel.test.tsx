import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@/test/render';
import { SuggestionsPanel } from './SuggestionsPanel';

vi.mock('@/hooks/useDateFormat', () => ({
  useDateFormat: () => ({ formatDate: (d: string) => d }),
}));

const item = (key: string) => ({ key });
const props = {
  title: 'Suggested',
  subtitle: 'From history',
  failed: false,
  onRetry: vi.fn(),
  describe: (s: { key: string }) => ({ heading: s.key, detail: 'detail' }),
  act: (s: { key: string }, id?: string) => <button type="button">act-{id ?? s.key}</button>,
  onDismiss: vi.fn(),
  onRestore: vi.fn(),
  busyKey: null,
};

describe('SuggestionsPanel', () => {
  it('dismisses a suggestion and lists dismissed ones to act on or restore', () => {
    const dismissed = {
      id: 'd1',
      dismissedAt: '2026-01-01T00:00:00Z',
      expiresAt: '2029-01-01T00:00:00Z',
      suggestion: item('Gym'),
    };
    render(<SuggestionsPanel {...props} list={{ suggestions: [item('Netflix')], dismissed: [dismissed] }} />);

    fireEvent.click(screen.getByLabelText('Dismiss the suggestion for Netflix'));
    expect(props.onDismiss).toHaveBeenCalledWith(item('Netflix'));

    expect(screen.getByText('Dismissed (1)')).toBeInTheDocument();
    expect(screen.getByText('act-d1')).toBeInTheDocument();
    expect(screen.getByText(/kept until 2029-01-01/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Restore the suggestion for Gym'));
    expect(props.onRestore).toHaveBeenCalledWith(dismissed);
  });

  it('says a failed load failed, never that there is nothing', () => {
    render(<SuggestionsPanel {...props} list={null} failed />);
    expect(screen.getByRole('alert')).toHaveTextContent('Suggestions could not be loaded.');
    expect(screen.queryByText('No suggestions right now.')).not.toBeInTheDocument();
  });
});
