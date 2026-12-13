'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import {
  NotificationChannelsPanel,
  type ChannelRow,
} from '@/components/admin/NotificationChannelsPanel';
import { useAuthStore } from '@/store/authStore';
import { adminNotificationsApi } from '@/lib/admin-notifications';
import { userSettingsApi } from '@/lib/user-settings';
import { createLogger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/errors';

const logger = createLogger('AdminNotifications');

export default function AdminNotificationsPage() {
  return (
    <ProtectedRoute>
      <AdminNotificationsContent />
    </ProtectedRoute>
  );
}

/**
 * Instance-level notification settings: which channels this deployment offers.
 * Email follows the SMTP configuration, and Windows notifications carry an
 * instance switch; every account then chooses per category in its own matrix.
 *
 * Nothing here is per user: an administrator decides what the deployment can
 * send, every account manages its own preferences in its own settings, and this
 * page has no route to another user's notifications (discussion #1291).
 */
function AdminNotificationsContent() {
  const t = useTranslations('admin.notificationsPage');
  const router = useRouter();
  const currentUser = useAuthStore((s) => s.user);

  const [smtpConfigured, setSmtpConfigured] = useState<boolean | null>(null);
  // null is "not read yet, or the read failed", kept distinct from off so the
  // row never claims a state the server did not report.
  const [windowsEnabled, setWindowsEnabled] = useState<boolean | null>(null);
  const [isTogglingWindows, setIsTogglingWindows] = useState(false);

  // Gated on the role rather than fired unconditionally: an administrator-only
  // endpoint answers a non-admin with a 403, and the only thing that reaches the
  // screen is an error toast on a page they are already being redirected away
  // from. `undefined` while the store hydrates is neither -- it just waits.
  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    if (currentUser && currentUser.role !== 'admin') {
      router.push('/dashboard');
    }
  }, [currentUser, router]);

  useEffect(() => {
    if (!isAdmin) return;
    userSettingsApi
      .getSmtpStatus()
      .then((status) => setSmtpConfigured(status.configured))
      // null keeps "we do not know" distinct from "not configured": the email
      // row then says the status is unavailable rather than claiming SMTP is off.
      .catch(() => setSmtpConfigured(null));
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    adminNotificationsApi
      .getWindowsChannel()
      .then((channel) => setWindowsEnabled(channel.enabled))
      .catch((error) => {
        logger.error('Failed to load the Windows notifications setting:', error);
        setWindowsEnabled(null);
      });
  }, [isAdmin]);

  const handleToggleWindows = async () => {
    if (windowsEnabled === null) return;
    const next = !windowsEnabled;
    setIsTogglingWindows(true);
    try {
      const updated = await adminNotificationsApi.setWindowsEnabled(next);
      setWindowsEnabled(updated.enabled);
      toast.success(
        updated.enabled ? t('toasts.windowsEnabled') : t('toasts.windowsDisabled'),
      );
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.windowsToggleFailed')));
    } finally {
      setIsTogglingWindows(false);
    }
  };

  if (!isAdmin) {
    return null;
  }

  const channels: ChannelRow[] = [
    {
      id: 'in-app',
      name: t('channels.inApp.name'),
      description: t('channels.inApp.description'),
      state: 'on',
    },
    {
      id: 'email',
      name: t('channels.email.name'),
      description: t('channels.email.description'),
      // Three states, not two. `null` is "we could not read the status",
      // and drawing it as "Unavailable" contradicted the note beside it and
      // sent an operator to configure SMTP that may already be configured.
      state:
        smtpConfigured === null
          ? 'unknown'
          : smtpConfigured
            ? 'on'
            : 'unconfigured',
      unavailableNote:
        smtpConfigured === null
          ? t('channels.email.statusUnavailable')
          : smtpConfigured
            ? undefined
            : t('channels.email.missingSmtp'),
    },
    {
      id: 'windows',
      name: t('channels.windows.name'),
      description: t('channels.windows.description'),
      // Its own switch: it is raised by the desktop app on this PC from the
      // bell's rows, with no internet.
      state:
        windowsEnabled === null ? 'unknown' : windowsEnabled ? 'on' : 'off',
      unavailableNote:
        windowsEnabled === null
          ? t('channels.windows.statusUnavailable')
          : undefined,
      toggle:
        windowsEnabled === null
          ? undefined
          : {
              label: t('channels.windows.toggleLabel'),
              checked: windowsEnabled,
              onChange: handleToggleWindows,
              disabled: isTogglingWindows,
            },
    },
  ];

  return (
    <PageLayout>
      <main className="ui-settings-main px-4 pt-6 pb-8 sm:px-6 lg:px-12">
        <PageHeader
          title={t('title')}
          subtitle={t('subtitle')}
          help='adminNotifications'
        />

        <div className="space-y-6">
          <Card
            as="section"
            className="overflow-hidden"
            aria-labelledby="admin-notification-channels-heading"
          >
            <h2
              id="admin-notification-channels-heading"
              className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-gray-900 sm:px-6 dark:border-gray-700 dark:text-gray-100"
            >
              {t('channelsHeading')}
            </h2>
            <NotificationChannelsPanel channels={channels} />
          </Card>

          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t('perAccountNote')}
          </p>
        </div>
      </main>

    </PageLayout>
  );
}
