'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { SettingSwitchRow } from '@/components/settings/internet/SettingSwitchRow';
import { emailReceiptsApi } from '@/lib/email-receipts-api';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import type { EmailReceiptMailbox } from '@/types/email-receipts';

const logger = createLogger('MailboxPollingToggle');

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; mailbox: EmailReceiptMailbox | null };

/** The automatic reading of the receipt mailbox. */
export function MailboxPollingToggle({ online }: { online: boolean }) {
  const t = useTranslations('settings.internet.mailbox');
  const [state, setState] = useState<State>({ status: 'loading' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    emailReceiptsApi.mailbox
      .get()
      .then((mailbox) => {
        if (active) setState({ status: 'ready', mailbox });
      })
      .catch((error) => {
        logger.error(error);
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, []);

  const mailbox = state.status === 'ready' ? state.mailbox : null;

  const toggle = async (next: boolean) => {
    setSaving(true);
    try {
      const saved = await emailReceiptsApi.mailbox.updateSettings({ enabled: next });
      setState({ status: 'ready', mailbox: saved });
      toast.success(next ? t('enabled') : t('disabled'));
    } catch (error) {
      toast.error(getErrorMessage(error, t('saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">{t('title')}</h3>
      {state.status === 'error' && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('loadFailed')}</p>
      )}
      {state.status === 'ready' && !mailbox && (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('none')}</p>
      )}
      {mailbox && (
        <div className="flex items-center">
          <SettingSwitchRow
            label={t('toggleLabel')}
            checked={online && mailbox.enabled}
            disabled={!online || saving}
            onChange={(next) => void toggle(next)}
          />
          <InfoTooltip text={t('help')} />
        </div>
      )}
      <p className="text-xs">
        <Link href="/email-receipts" className="text-blue-600 hover:underline dark:text-blue-400">
          {t('manage')}
        </Link>
      </p>
    </div>
  );
}
