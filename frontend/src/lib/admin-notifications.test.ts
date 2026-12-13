import { describe, it, expect, vi, beforeEach } from 'vitest';
import apiClient from './api';
import { adminNotificationsApi } from './admin-notifications';

vi.mock('./api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

describe('adminNotificationsApi', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the instance Windows notifications switch', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: { enabled: true } });

    const channel = await adminNotificationsApi.getWindowsChannel();

    expect(apiClient.get).toHaveBeenCalledWith('/admin/notifications/windows');
    expect(channel.enabled).toBe(true);
  });

  it('switches Windows notifications through one boolean', async () => {
    vi.mocked(apiClient.patch).mockResolvedValue({ data: { enabled: false } });

    const channel = await adminNotificationsApi.setWindowsEnabled(false);

    expect(apiClient.patch).toHaveBeenCalledWith(
      '/admin/notifications/windows',
      { enabled: false },
    );
    expect(channel.enabled).toBe(false);
  });
});
