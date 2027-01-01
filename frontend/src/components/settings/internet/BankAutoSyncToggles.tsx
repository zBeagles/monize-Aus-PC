'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { SettingSwitchRow } from '@/components/settings/internet/SettingSwitchRow';
import { bankSyncApi } from '@/lib/bank-sync';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import type { BankSyncConnection } from '@/types/bank-sync';

const logger = createLogger('BankAutoSyncToggles');

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; connections: BankSyncConnection[] };

/** The daily automatic sync of each bank connection. */
export function BankAutoSyncToggles({ online }: { online: boolean }) {
  const t = useTranslations('settings.internet.bankSync');
  const tCard = useTranslations('settings.bankSync.connection');
  const [state, setState] = useState<State>({ status: 'loading' });
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    bankSyncApi
      .listConnections()
      .then((all) => {
        if (!active) return;
        // The same connections the Bank Sync page offers the switch on.
        const connections = (all ?? []).filter(
          (c) => c.status === 'active' || c.status === 'expired',
        );
        setState({ status: 'ready', connections });
      })
      .catch((error) => {
        logger.error(error);
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, []);

  const setAutoSync = (id: string, autoSync: boolean) =>
    setState((prev) =>
      prev.status === 'ready'
        ? { ...prev, connections: prev.connections.map((c) => (c.id === id ? { ...c, autoSync } : c)) }
        : prev,
    );

  const toggle = async (id: string, next: boolean) => {
    setSavingId(id);
    setAutoSync(id, next);
    try {
      await bankSyncApi.updateConnection(id, { autoSync: next });
      toast.success(next ? tCard('autoSyncOn') : tCard('autoSyncOff'));
    } catch (error) {
      setAutoSync(id, !next);
      toast.error(getErrorMessage(error, tCard('autoSyncFailed')));
    } finally {
      setSavingId(null);
    }
  };

  // Bank sync is not offered to new users here; only an existing connection
  // still needs its switch.
  if (state.status === 'loading' || (state.status === 'ready' && state.connections.length === 0)) {
    return null;
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">{t('title')}</h3>
      {state.status === 'error' && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('loadFailed')}</p>
      )}
      {state.status === 'ready' &&
        state.connections.map((connection) => (
          <SettingSwitchRow
            key={connection.id}
            label={t('toggleLabel', { bank: connection.institutionName })}
            checked={online && connection.autoSync}
            disabled={!online || savingId !== null}
            onChange={(next) => void toggle(connection.id, next)}
          />
        ))}
      <p className="text-xs">
        <Link href="/settings/bank-sync" className="text-blue-600 hover:underline dark:text-blue-400">
          {t('manage')}
        </Link>
      </p>
    </div>
  );
}
