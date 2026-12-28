import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { renderHook } from '@/test/render';
import { useRegisterFilterFacets } from './useRegisterFilterFacets';

const getFilterFacets = vi.fn();
vi.mock('@/lib/transactions', () => ({
  transactionsApi: { getFilterFacets: (...args: unknown[]) => getFilterFacets(...args) },
}));

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

describe('useRegisterFilterFacets', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getFilterFacets.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('asks nothing while no filter is applied', async () => {
    const { result } = renderHook(() => useRegisterFilterFacets({}, false, 0));
    await settle();
    expect(getFilterFacets).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });

  it('returns the answer, and null (offer everything) once a lookup fails', async () => {
    getFilterFacets.mockResolvedValueOnce({ payeeIds: ['p'] }).mockRejectedValueOnce(new Error('x'));
    const { result, rerender } = renderHook(
      ({ key }: { key: number }) => useRegisterFilterFacets({ search: 'a' }, true, key),
      { initialProps: { key: 0 } },
    );
    await settle();
    expect(result.current).toEqual({ payeeIds: ['p'] });
    rerender({ key: 1 });
    await settle();
    expect(result.current).toBeNull();
  });
});
