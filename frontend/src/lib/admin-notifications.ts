import apiClient from './api';

/** The deployment-wide Windows notifications switch. */
export interface WindowsNotificationChannel {
  enabled: boolean;
}

export const adminNotificationsApi = {
  getWindowsChannel: async (): Promise<WindowsNotificationChannel> => {
    const response = await apiClient.get<WindowsNotificationChannel>(
      '/admin/notifications/windows',
    );
    return response.data;
  },

  setWindowsEnabled: async (
    enabled: boolean,
  ): Promise<WindowsNotificationChannel> => {
    const response = await apiClient.patch<WindowsNotificationChannel>(
      '/admin/notifications/windows',
      { enabled },
    );
    return response.data;
  },
};
