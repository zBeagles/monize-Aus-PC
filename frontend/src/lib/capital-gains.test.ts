import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './api';
import { capitalGainsApi } from './capital-gains';

vi.mock('./api', () => ({ default: { get: vi.fn(), put: vi.fn() } }));

describe('capitalGainsApi', () => {
  beforeEach(() => {
    vi.mocked(apiClient.get).mockReset().mockResolvedValue({ data: { financialYear: 2026 } });
    vi.mocked(apiClient.put).mockReset().mockResolvedValue({});
  });

  it('reads a year for a person, or for the account owner', async () => {
    expect(await capitalGainsApi.get(2026, 'm1')).toEqual({ financialYear: 2026 });
    expect(apiClient.get).toHaveBeenCalledWith('/capital-gains', { params: { year: 2026, member: 'm1' } });
    await capitalGainsApi.get(2026, null);
    expect(apiClient.get).toHaveBeenLastCalledWith('/capital-gains', { params: { year: 2026 } });
  });

  it('writes the losses and the sale method', async () => {
    await capitalGainsApi.setOpeningLoss(null, 2026, null);
    expect(apiClient.put).toHaveBeenCalledWith(
      '/capital-gains/opening-losses', { financialYear: 2026, amount: null }, { params: {} },
    );
    await capitalGainsApi.setSaleMethod('t1', 'lowestGain');
    expect(apiClient.put).toHaveBeenLastCalledWith('/capital-gains/sales/t1/method', { method: 'lowestGain' });
  });
});
