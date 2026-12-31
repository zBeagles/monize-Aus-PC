import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@/test/render';
import { useAuthStore } from '@/store/authStore';
import { BillSuggestions } from './BillSuggestions';

const mockGetBills = vi.fn().mockResolvedValue({ suggestions: [], dismissed: [] });
vi.mock('@/lib/suggestions', () => ({
  suggestionsApi: { getBills: (...a: unknown[]) => mockGetBills(...a) },
}));

describe('BillSuggestions', () => {
  it('shows a delegate nothing and asks for nothing', async () => {
    await act(async () => {
      useAuthStore.setState({ actingAsUserId: 'owner-1' } as never);
    });
    await act(async () => {
      render(<BillSuggestions onCreated={vi.fn()} />);
    });
    expect(screen.queryByText('Suggested from your history')).not.toBeInTheDocument();
    expect(mockGetBills).not.toHaveBeenCalled();
    await act(async () => {
      useAuthStore.setState({ actingAsUserId: null } as never);
    });
  });
});
