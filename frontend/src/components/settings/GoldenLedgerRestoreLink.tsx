'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { InfoTooltip } from '@/components/ui/InfoTooltip';

/**
 * The golden ledger backup ships in the installation package, in the
 * frontend's public folder (docs/future-plans/golden-ledger-regression.md, G10).
 * It is a made-up household for trying the regression figures by hand.
 */
export const GOLDEN_LEDGER_BACKUP_URL = '/regression/golden-ledger-backup.json.gz';
export const GOLDEN_LEDGER_BACKUP_FILE_NAME = 'golden-ledger-backup.json.gz';

interface GoldenLedgerRestoreLinkProps {
  /**
   * Hands the file to the restore form, the same door a picked file or a
   * server-listed backup uses, so the password confirmation, the warning and
   * the summary are the ones every restore gets.
   */
  onSelected: (file: File) => Promise<void> | void;
}

export function GoldenLedgerRestoreLink({ onSelected }: GoldenLedgerRestoreLinkProps) {
  const t = useTranslations('settings.backupRestore.restore.goldenLedger');
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    setLoading(true);
    try {
      const response = await fetch(GOLDEN_LEDGER_BACKUP_URL, { credentials: 'same-origin' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      await onSelected(new File([blob], GOLDEN_LEDGER_BACKUP_FILE_NAME, { type: blob.type }));
    } catch {
      toast.error(t('loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <p className="mb-4 flex items-center gap-1 text-sm">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="text-blue-600 hover:underline disabled:opacity-60 dark:text-blue-400"
      >
        {t('link')}
      </button>
      <InfoTooltip text={t('tooltip')} />
    </p>
  );
}
