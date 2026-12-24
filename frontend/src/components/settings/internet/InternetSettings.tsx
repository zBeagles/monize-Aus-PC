'use client';

import { useCallback, useState, type ReactNode } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { PayeeContactLookupToggle } from '@/components/settings/payee-lookup/PayeeContactLookupToggle';
import { BankAutoSyncToggles } from '@/components/settings/internet/BankAutoSyncToggles';
import { MailboxPollingToggle } from '@/components/settings/internet/MailboxPollingToggle';
import { SettingSwitchRow } from '@/components/settings/internet/SettingSwitchRow';
import { useContactLookupAvailable } from '@/hooks/useContactLookupAvailable';
import { invalidateCache } from '@/lib/apiCache';
import { getErrorMessage } from '@/lib/errors';
import { internetAccessOn } from '@/lib/internet-access';
import { userSettingsApi } from '@/lib/user-settings';
import { usePreferencesStore } from '@/store/preferencesStore';
import type { UpdatePreferencesData, UserPreferences } from '@/types/auth';

interface InternetSettingsProps {
  preferences: UserPreferences;
  onPreferencesUpdated: (prefs: UserPreferences) => void;
}

function Feature({ children }: { children: ReactNode }) {
  return <div className="border-t border-gray-200 pt-4 dark:border-gray-700">{children}</div>;
}

/**
 * The one place every internet toggle of a user is switched: the master switch,
 * then each feature under it. While the master is off they all show off and
 * cannot be changed; the server switches them off when the master changes, so
 * each is turned back on one at a time.
 */
export function InternetSettings({ preferences, onPreferencesUpdated }: InternetSettingsProps) {
  const t = useTranslations('settings.preferences');
  const tInternet = useTranslations('settings.internet');
  const updatePreferencesStore = usePreferencesStore((s) => s.updatePreferences);
  const lookup = useContactLookupAvailable();
  const [saving, setSaving] = useState(false);
  // Bumped when the server has switched the features off, so the rows that
  // hold their own copy of a setting read it again.
  const [generation, setGeneration] = useState(0);
  const online = internetAccessOn(preferences);

  const save = useCallback(
    async (patch: UpdatePreferencesData) => {
      setSaving(true);
      try {
        const updated = await userSettingsApi.updatePreferences(patch);
        onPreferencesUpdated(updated);
        updatePreferencesStore(updated);
        if (patch.internetAccessEnabled !== undefined) {
          invalidateCache('bank-sync:');
          setGeneration((n) => n + 1);
        }
        toast.success(t('toasts.saved'));
      } catch (error) {
        toast.error(getErrorMessage(error, t('toasts.saveFailed')));
      } finally {
        setSaving(false);
      }
    },
    [onPreferencesUpdated, updatePreferencesStore, t],
  );

  return (
    <div className={`${CARD_CLASS} p-6 mb-6`} data-testid="internet-group">
      <h2 className="mb-1 text-lg font-semibold text-gray-900 dark:text-gray-100">
        {tInternet('heading')}
      </h2>
      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{tInternet('description')}</p>

      <div className="space-y-4">
        <div className="flex items-center">
          <SettingSwitchRow
            label={t('internetAccessLabel')}
            checked={online}
            disabled={saving}
            onChange={(next) => void save({ internetAccessEnabled: next })}
          />
          <InfoTooltip text={t('internetAccessTooltip')} />
        </div>
        {!online && (
          <p className="text-xs text-gray-500 dark:text-gray-400">{tInternet('offHelp')}</p>
        )}

        <Feature>
          <div className="flex items-center">
            <SettingSwitchRow
              label={t('allowExternalLookupsLabel')}
              checked={online && preferences.allowExternalLookups === true}
              disabled={saving || !online}
              onChange={(next) => void save({ allowExternalLookups: next })}
            />
            <InfoTooltip text={t('allowExternalLookupsTooltip')} />
          </div>
        </Feature>

        <PayeeContactLookupToggle
          disabled={saving}
          lookupAvailable={lookup.resolved && !lookup.failed ? lookup.available : undefined}
        />
        <p className="-mt-2 text-xs">
          <Link href="/settings#payee-lookup" className="text-blue-600 hover:underline dark:text-blue-400">
            {tInternet('payeeSourcesLink')}
          </Link>
        </p>

        <Feature>
          <BankAutoSyncToggles key={generation} online={online} />
        </Feature>

        <Feature>
          <MailboxPollingToggle key={generation} online={online} />
        </Feature>
      </div>
    </div>
  );
}
